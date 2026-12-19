use std::sync::OnceLock;
use std::time::{Duration, Instant};

use crate::diagnostics::{self, DIAGNOSTIC_COOLDOWN, DiagnosticThrottle, MAX_OUTPUT_BYTES};
use crate::error::RouterError;
use crate::models::{
    DdnsConfig, DdnsUpdatePayload, RouterDiagnosticKind, RouterDiagnosticRequest,
    RouterDiagnosticResult, RouterLogState,
};
use crate::security;

use super::xml::{DdnsConfigRaw, DdnsProviderOption, RouterTracerouteRaw};
use super::{
    VIEW_MENU3_PARAMS, ZteF670lAdapter, check_view_markers_or_err, check_xml_objects_or_err,
    crypto, xml,
};

const VIEW_NETWORK_DIAG: &str = "networkDiag";
const DATA_NETWORK_PING: &str = "networkdiag_ping_lua.lua";
const DATA_NETWORK_TRACEROUTE: &str = "networkdiag_traceroute_lua.lua";

const VIEW_LOG_MGR: &str = "logMgr";
const DATA_SYSLOG_MGR: &str = "log_syslogmgr_lua.lua";

const VIEW_DDNS: &str = "ddns";
const DATA_DDNS: &str = "ddns_lua.lua";

const ROUTER_DIAG_POLL_INTERVAL: Duration = Duration::from_secs(1);
const ROUTER_DIAG_MAX_POLL_DURATION: Duration = Duration::from_secs(15);

const SYSTEM_PRIVILEGE_MSG: &str = "Router-side diagnostics, system logs, and DDNS controls require a superadmin (adminpldt) router account on ZTE F670L firmware.";

fn router_diagnostic_throttle() -> &'static DiagnosticThrottle {
    static THROTTLE: OnceLock<DiagnosticThrottle> = OnceLock::new();
    THROTTLE.get_or_init(|| DiagnosticThrottle::new(DIAGNOSTIC_COOLDOWN))
}

fn map_system_privilege_err(err: RouterError) -> RouterError {
    match err {
        RouterError::UnsupportedPrivilege(_) => {
            RouterError::UnsupportedPrivilege(SYSTEM_PRIVILEGE_MSG.into())
        }
        other => other,
    }
}

fn check_view_markers(html: &str, markers: &[&str]) -> Result<(), RouterError> {
    check_view_markers_or_err(html, markers, SYSTEM_PRIVILEGE_MSG)
}

fn check_xml_object_access(body: &str, expected_object: &str) -> Result<(), RouterError> {
    check_xml_objects_or_err(body, &[expected_object], SYSTEM_PRIVILEGE_MSG)
}

/// Builds the exact form fields for `networkdiag_ping_lua.lua` (`IF_ACTION=PingDiagnosis`).
fn build_router_ping_fields(target: &str, interface_id: Option<&str>) -> Vec<(String, String)> {
    vec![
        ("IF_ACTION".into(), "PingDiagnosis".into()),
        ("_InstID".into(), String::new()),
        ("Host".into(), target.to_string()),
        ("Interface".into(), interface_id.unwrap_or("").to_string()),
        ("Btn_PingDiagnosis".into(), String::new()),
        ("PingAck".into(), String::new()),
    ]
}

/// Builds the exact form fields for `networkdiag_traceroute_lua.lua` (`IF_ACTION=TraceRouteDiagnosis`),
/// preserving router defaults (`MaxHopCount`, `Timeout`, `Protocol`) and `Control=0`.
fn build_router_traceroute_fields(
    target: &str,
    interface_id: Option<&str>,
    defaults: Option<&RouterTracerouteRaw>,
) -> Vec<(String, String)> {
    let max_hops = defaults
        .map(|d| d.max_hop_count.as_str())
        .filter(|s| !s.is_empty())
        .unwrap_or("30");
    let timeout = defaults
        .map(|d| d.timeout.as_str())
        .filter(|s| !s.is_empty())
        .unwrap_or("5000");
    let protocol = defaults
        .map(|d| d.protocol.as_str())
        .filter(|s| !s.is_empty())
        .unwrap_or("UDP");

    vec![
        ("IF_ACTION".into(), "TraceRouteDiagnosis".into()),
        ("_InstID".into(), String::new()),
        ("Control".into(), "0".into()),
        ("Host".into(), target.to_string()),
        ("Interface".into(), interface_id.unwrap_or("").to_string()),
        ("MaxHopCount".into(), max_hops.to_string()),
        ("Timeout".into(), timeout.to_string()),
        ("Protocol".into(), protocol.to_string()),
        ("Btn_TraceRouteDiagnosis".into(), String::new()),
        ("Result".into(), String::new()),
    ]
}

/// Builds the exact form fields for `ddns_lua.lua` (`IF_ACTION=Apply`), preserving `_InstID`
/// and `Interface`, resolving provider `serviceInst`/`Server` metadata from `menuView`,
/// and applying ZTE `setEncode` AES-256-CBC + RSA-2048 encryption to `Password` when enabled.
fn build_ddns_update_fields(
    existing: &DdnsConfigRaw,
    providers: &[DdnsProviderOption],
    payload: &DdnsUpdatePayload,
    encode_password: bool,
    rsa_pubkey_pem: Option<&str>,
) -> Result<Vec<(String, String)>, RouterError> {
    let matched_provider = providers
        .iter()
        .find(|p| p.name.eq_ignore_ascii_case(&payload.provider))
        .or_else(|| providers.first());

    let effective_provider = if payload.provider.is_empty() {
        matched_provider
            .map(|p| p.name.as_str())
            .unwrap_or(existing.provider.as_str())
    } else {
        payload.provider.as_str()
    };

    let service_inst = matched_provider
        .map(|p| p.service_inst.as_str())
        .unwrap_or("IGD.DDNSS1");
    let service_url = matched_provider
        .map(|p| p.service_url.as_str())
        .unwrap_or("");

    let effective_password = payload
        .password
        .as_deref()
        .or(existing.existing_password.as_deref())
        .unwrap_or("");

    let (password_wire, encode_key_value) = if encode_password && !effective_password.is_empty() {
        let crypto_key = crypto::generate_random_digits(16);
        let crypto_iv = crypto::generate_random_digits(16);
        let encrypted = crypto::encode_para_value(effective_password, &crypto_key, &crypto_iv)?;
        let encoded_key = crypto::encode_key(&crypto_key, &crypto_iv, rsa_pubkey_pem)?;
        (encrypted, Some(encoded_key))
    } else {
        (effective_password.to_string(), None)
    };

    let mut fields = vec![
        ("IF_ACTION".into(), "Apply".into()),
        ("_InstID".into(), existing.inst_id.clone()),
        ("Service".into(), effective_provider.to_string()),
        ("serviceInst".into(), service_inst.to_string()),
        ("Name".into(), effective_provider.to_string()),
        ("Server".into(), service_url.to_string()),
        ("Interface".into(), existing.interface_id.clone()),
        (
            "Enable".into(),
            if payload.enabled { "1" } else { "0" }.into(),
        ),
        ("serviceUrl".into(), service_url.to_string()),
        ("Username".into(), payload.username.clone()),
        ("Password".into(), password_wire),
    ];

    // ZTE firmware JS (`#13` menuView) marks `#DomainName` as `PostIgnore` for `DtDNS` and `phddns`.
    let omit_domain = effective_provider.eq_ignore_ascii_case("DtDNS")
        || effective_provider.eq_ignore_ascii_case("phddns");
    if !omit_domain {
        fields.push(("DomainName".into(), payload.domain_name.clone()));
    }

    fields.push(("Btn_cancel_Ddns".into(), String::new()));
    fields.push(("Btn_apply_Ddns".into(), String::new()));

    if let Some(encoded_kv) = encode_key_value {
        fields.push(("encode".into(), encoded_kv));
    }

    Ok(fields)
}

impl ZteF670lAdapter {
    async fn prime_network_diag_view(&self) -> Result<(), RouterError> {
        let html = match self
            .prime_menu_view_with_params(VIEW_NETWORK_DIAG, VIEW_MENU3_PARAMS)
            .await
        {
            Ok(h) => h,
            Err(RouterError::SessionExpired) => {
                self.reauthenticate().await?;
                self.prime_menu_view_with_params(VIEW_NETWORK_DIAG, VIEW_MENU3_PARAMS)
                    .await
                    .map_err(map_system_privilege_err)?
            }
            Err(err) => return Err(map_system_privilege_err(err)),
        };

        match check_view_markers(
            &html,
            &[
                DATA_NETWORK_PING,
                DATA_NETWORK_TRACEROUTE,
                "id=\"PingDiagnosis\"",
                "id=\"TraceRouteDiagnosis\"",
            ],
        ) {
            Ok(()) => Ok(()),
            Err(RouterError::SessionExpired) => {
                self.reauthenticate().await?;
                let retry_html = self
                    .prime_menu_view_with_params(VIEW_NETWORK_DIAG, VIEW_MENU3_PARAMS)
                    .await
                    .map_err(map_system_privilege_err)?;
                check_view_markers(
                    &retry_html,
                    &[
                        DATA_NETWORK_PING,
                        DATA_NETWORK_TRACEROUTE,
                        "id=\"PingDiagnosis\"",
                        "id=\"TraceRouteDiagnosis\"",
                    ],
                )
            }
            Err(err) => Err(err),
        }
    }

    async fn poll_menu_data_with_reauth(
        &self,
        data_tag: &str,
        expected_object: &str,
    ) -> Result<String, RouterError> {
        let first = self
            .get_menu_data_once(data_tag, &[], false, None)
            .await
            .map_err(map_system_privilege_err);

        match first {
            Ok(body) => match check_xml_object_access(&body, expected_object) {
                Ok(()) => Ok(body),
                Err(RouterError::SessionExpired) => {
                    self.reauthenticate().await?;
                    self.prime_network_diag_view().await?;
                    let retry = self
                        .get_menu_data_once(data_tag, &[], false, None)
                        .await
                        .map_err(map_system_privilege_err)?;
                    check_xml_object_access(&retry, expected_object)?;
                    Ok(retry)
                }
                Err(err) => Err(err),
            },
            Err(RouterError::SessionExpired) => {
                self.reauthenticate().await?;
                self.prime_network_diag_view().await?;
                let retry = self
                    .get_menu_data_once(data_tag, &[], false, None)
                    .await
                    .map_err(map_system_privilege_err)?;
                check_xml_object_access(&retry, expected_object)?;
                Ok(retry)
            }
            Err(err) => Err(err),
        }
    }

    pub(super) async fn execute_router_diagnostic(
        &self,
        request: RouterDiagnosticRequest,
    ) -> Result<RouterDiagnosticResult, RouterError> {
        let validated = security::validate_router_diagnostic_request(&request)?;
        let _permit = router_diagnostic_throttle().try_acquire()?;

        let started = Instant::now();
        self.prime_network_diag_view().await?;

        let (data_tag, expected_obj, fields) = match validated.kind {
            RouterDiagnosticKind::Ping => (
                DATA_NETWORK_PING,
                "<OBJ_DEVPING_ID",
                build_router_ping_fields(&validated.target, validated.interface_id.as_deref()),
            ),
            RouterDiagnosticKind::Traceroute => {
                let defaults = match self
                    .poll_menu_data_with_reauth(DATA_NETWORK_TRACEROUTE, "<OBJ_TRACERT_ID")
                    .await
                {
                    Ok(xml_body) => xml::parse_router_traceroute(&xml_body).ok(),
                    Err(RouterError::UnsupportedPrivilege(msg)) => {
                        return Err(RouterError::UnsupportedPrivilege(msg));
                    }
                    Err(_) => None,
                };
                (
                    DATA_NETWORK_TRACEROUTE,
                    "<OBJ_TRACERT_ID",
                    build_router_traceroute_fields(
                        &validated.target,
                        validated.interface_id.as_deref(),
                        defaults.as_ref(),
                    ),
                )
            }
        };

        let maybe_post_body = self
            .post_primed_menu_data_with_view_params(
                VIEW_NETWORK_DIAG,
                VIEW_MENU3_PARAMS,
                data_tag,
                &fields,
                false,
            )
            .await
            .map_err(map_system_privilege_err)?;
        if let Some(body) = maybe_post_body {
            xml::check_xml_error(&body)?;
        }

        let mut latest_output = String::new();
        let mut completed = false;

        loop {
            let poll_xml = self
                .poll_menu_data_with_reauth(data_tag, expected_obj)
                .await?;

            let (pending, clean_out) = match validated.kind {
                RouterDiagnosticKind::Ping => {
                    let parsed = xml::parse_router_ping(&poll_xml)?;
                    (parsed.is_pending(), parsed.clean_output())
                }
                RouterDiagnosticKind::Traceroute => {
                    let parsed = xml::parse_router_traceroute(&poll_xml)?;
                    (parsed.is_pending(), parsed.clean_output())
                }
            };

            if !clean_out.is_empty() {
                latest_output = clean_out;
            }

            if !pending {
                completed = true;
                break;
            }

            if started.elapsed() >= ROUTER_DIAG_MAX_POLL_DURATION {
                break;
            }

            let remaining = ROUTER_DIAG_MAX_POLL_DURATION.saturating_sub(started.elapsed());
            tokio::time::sleep(remaining.min(ROUTER_DIAG_POLL_INTERVAL)).await;
        }

        if latest_output.is_empty() {
            latest_output = if completed {
                "Diagnostic completed with no text output from router.".into()
            } else {
                format!(
                    "Router diagnostic is still running after {} seconds.",
                    ROUTER_DIAG_MAX_POLL_DURATION.as_secs()
                )
            };
        }

        Ok(RouterDiagnosticResult {
            kind: validated.kind,
            target: validated.target,
            output: diagnostics::truncate_output(&latest_output, MAX_OUTPUT_BYTES),
            completed,
            duration_ms: started.elapsed().as_millis() as u64,
        })
    }

    async fn fetch_router_logs_xml_once(&self) -> Result<String, RouterError> {
        let html = self
            .prime_menu_view_with_params(VIEW_LOG_MGR, VIEW_MENU3_PARAMS)
            .await
            .map_err(map_system_privilege_err)?;
        check_view_markers(&html, &[DATA_SYSLOG_MGR, "OBJ_LOG_ID", "id=\"LogMgr\""])?;

        let body = self
            .get_menu_data_once(DATA_SYSLOG_MGR, &[], false, None)
            .await
            .map_err(map_system_privilege_err)?;
        check_xml_object_access(&body, "<OBJ_LOG_ID")?;
        Ok(body)
    }

    pub(super) async fn fetch_router_logs(&self) -> Result<RouterLogState, RouterError> {
        let xml_body = match self.fetch_router_logs_xml_once().await {
            Ok(body) => body,
            Err(RouterError::SessionExpired) => {
                self.reauthenticate().await?;
                self.fetch_router_logs_xml_once().await?
            }
            Err(err) => return Err(err),
        };
        xml::parse_router_syslog(&xml_body)
    }

    async fn fetch_ddns_html_and_xml_once(
        &self,
    ) -> Result<(Vec<DdnsProviderOption>, String), RouterError> {
        let html = self
            .prime_menu_view_with_params(VIEW_DDNS, VIEW_MENU3_PARAMS)
            .await
            .map_err(map_system_privilege_err)?;
        check_view_markers(&html, &[DATA_DDNS, "id=\"Ddns\"", "id=\"Provider\""])?;

        let providers = xml::parse_ddns_providers_from_html(&html);
        let body = self
            .get_menu_data_once(DATA_DDNS, &[], false, None)
            .await
            .map_err(map_system_privilege_err)?;
        check_xml_object_access(&body, "<OBJ_DDNSCLIENT_ID")?;

        Ok((providers, body))
    }

    async fn fetch_ddns_raw(
        &self,
    ) -> Result<(Vec<DdnsProviderOption>, DdnsConfigRaw), RouterError> {
        let (providers, xml_body) = match self.fetch_ddns_html_and_xml_once().await {
            Ok(pair) => pair,
            Err(RouterError::SessionExpired) => {
                self.reauthenticate().await?;
                self.fetch_ddns_html_and_xml_once().await?
            }
            Err(err) => return Err(err),
        };

        let session_token = self.current_session_token().await;
        let raw = xml::parse_ddns_config_with_token(&xml_body, session_token.as_deref())?;
        Ok((providers, raw))
    }

    pub(super) async fn fetch_ddns_config(&self) -> Result<DdnsConfig, RouterError> {
        let (providers, raw) = self.fetch_ddns_raw().await?;
        let supported_providers = if providers.is_empty() {
            vec![
                "DynDNS".into(),
                "DtDNS".into(),
                "No-IP".into(),
                "easyDNS".into(),
            ]
        } else {
            providers.into_iter().map(|p| p.name).collect()
        };

        let effective_provider = if raw.provider.is_empty() {
            supported_providers.first().cloned().unwrap_or_default()
        } else {
            raw.provider
        };

        Ok(DdnsConfig {
            enabled: raw.enabled,
            provider: effective_provider,
            supported_providers,
            username: raw.username,
            domain_name: raw.domain_name,
            status: raw.status,
            interface_id: raw.interface_id,
            has_password: raw.has_password,
        })
    }

    pub(super) async fn apply_ddns_config(
        &self,
        payload: DdnsUpdatePayload,
    ) -> Result<(), RouterError> {
        let validated = security::validate_ddns_update_payload(&payload)?;
        let (providers, existing) = self.fetch_ddns_raw().await?;
        let (comm_conf, rsa_pubkey_pem) = self.crypto_context().await;
        let encode_password =
            crypto::should_encode_write_field(comm_conf, existing.password_encoded);

        let fields = build_ddns_update_fields(
            &existing,
            &providers,
            &validated,
            encode_password,
            rsa_pubkey_pem.as_deref(),
        )?;

        let maybe_body = self
            .post_primed_menu_data_with_view_params(
                VIEW_DDNS,
                VIEW_MENU3_PARAMS,
                DATA_DDNS,
                &fields,
                false,
            )
            .await
            .map_err(map_system_privilege_err)?;
        if let Some(body) = maybe_body {
            xml::check_xml_error(&body)?;
        }
        Ok(())
    }
}

#[cfg(test)]
mod tests {
    use std::collections::HashMap;

    use super::*;

    #[test]
    fn ping_and_traceroute_fields_match_zte_schema() {
        let ping_map: HashMap<_, _> = build_router_ping_fields("1.1.1.1", Some("DEV.IP.IF3"))
            .into_iter()
            .collect();
        assert_eq!(
            ping_map.get("IF_ACTION").map(String::as_str),
            Some("PingDiagnosis")
        );
        assert_eq!(ping_map.get("Host").map(String::as_str), Some("1.1.1.1"));
        assert_eq!(
            ping_map.get("Interface").map(String::as_str),
            Some("DEV.IP.IF3")
        );
        assert!(ping_map.contains_key("PingAck"));

        let tr_defaults = RouterTracerouteRaw {
            max_hop_count: "24".into(),
            timeout: "4000".into(),
            protocol: "ICMP".into(),
            flag: "0".into(),
            diagnostics_state: "Complete".into(),
            result: String::new(),
        };
        let tr_map: HashMap<_, _> =
            build_router_traceroute_fields("example.com", None, Some(&tr_defaults))
                .into_iter()
                .collect();
        assert_eq!(
            tr_map.get("IF_ACTION").map(String::as_str),
            Some("TraceRouteDiagnosis")
        );
        assert_eq!(tr_map.get("Control").map(String::as_str), Some("0"));
        assert_eq!(tr_map.get("Host").map(String::as_str), Some("example.com"));
        assert_eq!(tr_map.get("Interface").map(String::as_str), Some(""));
        assert_eq!(tr_map.get("MaxHopCount").map(String::as_str), Some("24"));
        assert_eq!(tr_map.get("Timeout").map(String::as_str), Some("4000"));
        assert_eq!(tr_map.get("Protocol").map(String::as_str), Some("ICMP"));
    }

    #[test]
    fn ddns_fields_encrypt_password_and_preserve_interface_and_handle_dtdns() {
        let providers = vec![
            DdnsProviderOption {
                name: "DynDNS".into(),
                service_inst: "IGD.DDNSS1".into(),
                service_url: "http://www.dyndns.com".into(),
                service_port: "80".into(),
            },
            DdnsProviderOption {
                name: "DtDNS".into(),
                service_inst: "IGD.DDNSS2".into(),
                service_url: "http://www.dtdns.com".into(),
                service_port: "80".into(),
            },
            DdnsProviderOption {
                name: "No-IP".into(),
                service_inst: "IGD.DDNSS3".into(),
                service_url: "http://www.no-ip.com".into(),
                service_port: "80".into(),
            },
        ];
        let existing = DdnsConfigRaw {
            inst_id: "IGD.DDNSC1".into(),
            enabled: false,
            provider: "No-IP".into(),
            username: "olduser".into(),
            domain_name: "old.example.net".into(),
            status: "Disconnected".into(),
            interface_id: "DEV.IP.IF3".into(),
            has_password: true,
            existing_password: Some("SavedSecretPass1!".into()),
            password_encoded: true,
        };

        // 1. setEncode=true with new password encrypts Password and adds RSA-wrapped `encode`
        let enc_fields = build_ddns_update_fields(
            &existing,
            &providers,
            &DdnsUpdatePayload {
                enabled: true,
                provider: "No-IP".into(),
                username: "homeuser".into(),
                password: Some("NewDdnsSecret99!".into()),
                domain_name: "home.example.net".into(),
            },
            true,
            None,
        )
        .expect("encrypted DDNS fields should build");
        let enc_map: HashMap<_, _> = enc_fields.into_iter().collect();
        assert_eq!(
            enc_map.get("_InstID").map(String::as_str),
            Some("IGD.DDNSC1")
        );
        assert_eq!(
            enc_map.get("Interface").map(String::as_str),
            Some("DEV.IP.IF3")
        );
        assert_eq!(
            enc_map.get("serviceInst").map(String::as_str),
            Some("IGD.DDNSS3")
        );
        assert_eq!(
            enc_map.get("Server").map(String::as_str),
            Some("http://www.no-ip.com")
        );
        assert_eq!(enc_map.get("Enable").map(String::as_str), Some("1"));
        assert_eq!(
            enc_map.get("DomainName").map(String::as_str),
            Some("home.example.net")
        );
        assert_ne!(
            enc_map.get("Password").map(String::as_str),
            Some("NewDdnsSecret99!")
        );
        assert!(enc_map.contains_key("encode"));

        // 2. Omitting password preserves existing in-memory password & DtDNS omits DomainName
        let dtdns_fields = build_ddns_update_fields(
            &existing,
            &providers,
            &DdnsUpdatePayload {
                enabled: true,
                provider: "DtDNS".into(),
                username: "homeuser".into(),
                password: None,
                domain_name: String::new(),
            },
            false,
            None,
        )
        .expect("DtDNS fields should build");
        let dtdns_map: HashMap<_, _> = dtdns_fields.into_iter().collect();
        assert_eq!(
            dtdns_map.get("serviceInst").map(String::as_str),
            Some("IGD.DDNSS2")
        );
        assert_eq!(
            dtdns_map.get("Password").map(String::as_str),
            Some("SavedSecretPass1!")
        );
        assert!(!dtdns_map.contains_key("DomainName"));
        assert!(!dtdns_map.contains_key("encode"));
    }

    #[test]
    fn system_access_checks_distinguish_timeout_and_privilege_denial() {
        let timeout = "<ajax_response_xml_root><IF_ERRORSTR>SessionTimeout</IF_ERRORSTR></ajax_response_xml_root>";
        assert_eq!(
            check_view_markers(timeout, &[DATA_DDNS]),
            Err(RouterError::SessionExpired)
        );
        assert_eq!(
            check_xml_object_access(timeout, "<OBJ_LOG_ID"),
            Err(RouterError::SessionExpired)
        );
        assert!(matches!(
            check_view_markers("<html>Unauthorized</html>", &[DATA_DDNS]),
            Err(RouterError::UnsupportedPrivilege(_))
        ));
        assert!(matches!(
            check_xml_object_access(
                "<ajax_response_xml_root><IF_ERRORSTR>FAIL</IF_ERRORSTR></ajax_response_xml_root>",
                "<OBJ_DEVPING_ID"
            ),
            Err(RouterError::UnsupportedPrivilege(_))
        ));
    }
}
