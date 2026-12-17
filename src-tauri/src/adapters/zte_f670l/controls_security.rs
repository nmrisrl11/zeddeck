use crate::error::RouterError;
use crate::models::{
    DmzPayload, FirewallConfig, FirewallConfigPayload, FirewallLevel, RouterSecurityState,
    UpnpConfigPayload, UrlFilterMode, UrlFilterPolicyPayload, UrlFilterRule, UrlFilterRulePayload,
    UrlFilterState,
};
use crate::security;

use super::xml::{
    DmzConfigRaw, FirewallDosRaw, FirewallLevelRaw, UpnpConfigRaw, UrlFilterGlobalRaw,
};
use super::{
    VIEW_MENU3_PARAMS, ZteF670lAdapter, check_view_markers_or_err, check_xml_objects_or_err, xml,
};

const VIEW_DMZ: &str = "dmz";
const DATA_DMZ: &str = "firewall_dmz_lua.lua";

const VIEW_FIREWALL: &str = "firewall";
const DATA_FIREWALL_LEVEL: &str = "firewall_config_lua.lua";
const DATA_FIREWALL_DOS: &str = "firewall_dos_lua.lua";

const VIEW_UPNP: &str = "upnp";
const DATA_UPNP: &str = "upnp_upnp_lua.lua";

const VIEW_FILTER_CRITERIA: &str = "filterCriteria";
const DATA_FILTER_GLOBAL: &str = "firewall_filterglobal_lua.lua";
const DATA_URL_FILTER: &str = "firewall_urlfilter_m.lua";

const SECURITY_PRIVILEGE_MSG: &str = "Firewall, DMZ, UPnP, and URL filter controls require a superadmin (adminpldt) router account on ZTE F670L firmware.";

fn map_security_privilege_err(err: RouterError) -> RouterError {
    match err {
        RouterError::UnsupportedPrivilege(_) => {
            RouterError::UnsupportedPrivilege(SECURITY_PRIVILEGE_MSG.into())
        }
        other => other,
    }
}

fn check_view_markers(html: &str, markers: &[&str]) -> Result<(), RouterError> {
    check_view_markers_or_err(html, markers, SECURITY_PRIVILEGE_MSG)
}

fn check_xml_object_access(body: &str, expected_object: &str) -> Result<(), RouterError> {
    check_xml_objects_or_err(body, &[expected_object], SECURITY_PRIVILEGE_MSG)
}

fn firewall_level_wire_value(level: FirewallLevel) -> &'static str {
    match level {
        FirewallLevel::Low => "Low",
        FirewallLevel::Medium => "Middle",
        FirewallLevel::High => "High",
    }
}

/// Builds the exact form fields for `firewall_dmz_lua.lua` (`IF_ACTION=Apply`),
/// preserving `_InstID` and `WANCViewName` from the router's current DMZ configuration.
fn build_dmz_update_fields(existing: &DmzConfigRaw, payload: &DmzPayload) -> Vec<(String, String)> {
    let effective_client = if payload.internal_client.is_empty() && !payload.enabled {
        existing.config.internal_client.as_str()
    } else {
        payload.internal_client.as_str()
    };

    vec![
        ("IF_ACTION".into(), "Apply".into()),
        ("_InstID".into(), existing.inst_id.clone()),
        (
            "Enable".into(),
            if payload.enabled { "1" } else { "0" }.into(),
        ),
        ("WANCViewName".into(), existing.config.wan_interface.clone()),
        ("InternalClient".into(), effective_client.into()),
        ("Btn_cancel_Ipv4Dmz".into(), String::new()),
        ("Btn_apply_Ipv4Dmz".into(), String::new()),
    ]
}

/// Builds the exact form fields for `firewall_config_lua.lua` (`IF_ACTION=Apply`).
fn build_firewall_level_fields(
    existing: &FirewallLevelRaw,
    payload: &FirewallConfigPayload,
) -> Vec<(String, String)> {
    vec![
        ("IF_ACTION".into(), "Apply".into()),
        ("_InstID".into(), existing.inst_id.clone()),
        (
            "Enable".into(),
            if payload.enabled { "1" } else { "0" }.into(),
        ),
        (
            "Level".into(),
            firewall_level_wire_value(payload.level).into(),
        ),
        ("Btn_cancel_FirewallConf".into(), String::new()),
        ("Btn_apply_FirewallConf".into(), String::new()),
    ]
}

/// Builds the exact form fields for `firewall_dos_lua.lua` (`IF_ACTION=Apply`).
fn build_firewall_dos_fields(
    existing: &FirewallDosRaw,
    payload: &FirewallConfigPayload,
) -> Vec<(String, String)> {
    vec![
        ("IF_ACTION".into(), "Apply".into()),
        ("_InstID".into(), existing.inst_id.clone()),
        (
            "Enable".into(),
            if payload.dos_enabled { "1" } else { "0" }.into(),
        ),
        ("Threshold".into(), payload.dos_threshold.to_string()),
        ("Btn_cancel_FirewallConf".into(), String::new()),
        ("Btn_apply_FirewallConf".into(), String::new()),
    ]
}

/// Builds the exact form fields for `upnp_upnp_lua.lua` (`IF_ACTION=Apply`).
fn build_upnp_update_fields(
    existing: &UpnpConfigRaw,
    payload: &UpnpConfigPayload,
) -> Vec<(String, String)> {
    vec![
        ("IF_ACTION".into(), "Apply".into()),
        ("_InstID".into(), existing.inst_id.clone()),
        (
            "EnableUPnPIGD".into(),
            if payload.enabled { "1" } else { "0" }.into(),
        ),
        (
            "ADPeriod".into(),
            payload.advertisement_period_minutes.to_string(),
        ),
        ("TTL".into(), payload.ttl.to_string()),
    ]
}

fn url_filter_mode_wire_value(mode: UrlFilterMode) -> &'static str {
    match mode {
        UrlFilterMode::Blacklist => "0",
        UrlFilterMode::Whitelist => "1",
    }
}

/// Builds the exact form fields for `firewall_filterglobal_lua.lua` (`IF_ACTION=Apply`),
/// preserving `MacFilterEnable` and `MacFilterTarget` from the router's current global policy.
fn build_url_filter_policy_fields(
    existing: &UrlFilterGlobalRaw,
    payload: &UrlFilterPolicyPayload,
) -> Vec<(String, String)> {
    vec![
        ("IF_ACTION".into(), "Apply".into()),
        ("_InstID".into(), existing.inst_id.clone()),
        ("MacFilterEnable".into(), existing.mac_filter_enable.clone()),
        ("MacFilterTarget".into(), existing.mac_filter_target.clone()),
        (
            "UrlFilterEnable".into(),
            if payload.enabled { "1" } else { "0" }.into(),
        ),
        (
            "UrlFilterTarget".into(),
            url_filter_mode_wire_value(payload.mode).into(),
        ),
        ("Btn_cancel_FirewallConf".into(), String::new()),
        ("Btn_apply_FirewallConf".into(), String::new()),
    ]
}

/// Builds the exact LuQUID form fields for `firewall_urlfilter_m.lua` (`IF_ACTION=Apply`).
fn build_url_filter_rule_save_fields(payload: &UrlFilterRulePayload) -> Vec<(String, String)> {
    let inst_id = payload.id.as_deref().unwrap_or("-1");
    vec![
        ("IF_ACTION".into(), "Apply".into()),
        ("OBJ_FWURL_ID._OBJ_InstID".into(), inst_id.to_string()),
        ("OBJ_FWURL_ID.Name".into(), payload.name.clone()),
        ("OBJ_FWURL_ID.Url".into(), payload.url.clone()),
    ]
}

/// Builds the exact LuQUID form fields for `firewall_urlfilter_m.lua` (`IF_ACTION=Delete`).
fn build_url_filter_rule_delete_fields(
    id: &str,
    existing: Option<&UrlFilterRule>,
) -> Vec<(String, String)> {
    vec![
        ("IF_ACTION".into(), "Delete".into()),
        ("OBJ_FWURL_ID._OBJ_InstID".into(), id.to_string()),
        (
            "OBJ_FWURL_ID.Name".into(),
            existing.map(|r| r.name.clone()).unwrap_or_default(),
        ),
        (
            "OBJ_FWURL_ID.Url".into(),
            existing.map(|r| r.url.clone()).unwrap_or_default(),
        ),
    ]
}

impl ZteF670lAdapter {
    async fn fetch_dmz_xml_once(&self) -> Result<String, RouterError> {
        let html = self
            .prime_menu_view_with_params(VIEW_DMZ, VIEW_MENU3_PARAMS)
            .await
            .map_err(map_security_privilege_err)?;
        check_view_markers(&html, &[DATA_DMZ, "OBJ_FWDMZ_ID", "id=\"Ipv4Dmz\""])?;

        let body = self
            .get_menu_data_once(DATA_DMZ, &[], false, None)
            .await
            .map_err(map_security_privilege_err)?;
        check_xml_object_access(&body, "<OBJ_FWDMZ_ID")?;
        Ok(body)
    }

    async fn fetch_dmz_raw(&self) -> Result<DmzConfigRaw, RouterError> {
        let xml_body = match self.fetch_dmz_xml_once().await {
            Ok(body) => body,
            Err(RouterError::SessionExpired) => {
                self.reauthenticate().await?;
                self.fetch_dmz_xml_once().await?
            }
            Err(err) => return Err(err),
        };
        xml::parse_dmz_config(&xml_body)
    }

    async fn fetch_firewall_xml_once(&self) -> Result<(String, String), RouterError> {
        let html = self
            .prime_menu_view_with_params(VIEW_FIREWALL, VIEW_MENU3_PARAMS)
            .await
            .map_err(map_security_privilege_err)?;
        check_view_markers(
            &html,
            &[
                DATA_FIREWALL_LEVEL,
                DATA_FIREWALL_DOS,
                "id=\"FirewallConf\"",
            ],
        )?;

        let level_xml = self
            .get_menu_data_once(DATA_FIREWALL_LEVEL, &[], false, None)
            .await
            .map_err(map_security_privilege_err)?;
        check_xml_object_access(&level_xml, "<OBJ_FWLEVEL_ID")?;

        let dos_xml = self
            .get_menu_data_once(DATA_FIREWALL_DOS, &[], false, None)
            .await
            .map_err(map_security_privilege_err)?;
        check_xml_object_access(&dos_xml, "<OBJ_FWDOS_ID")?;

        Ok((level_xml, dos_xml))
    }

    async fn fetch_firewall_raw(&self) -> Result<(FirewallLevelRaw, FirewallDosRaw), RouterError> {
        let (level_xml, dos_xml) = match self.fetch_firewall_xml_once().await {
            Ok(pair) => pair,
            Err(RouterError::SessionExpired) => {
                self.reauthenticate().await?;
                self.fetch_firewall_xml_once().await?
            }
            Err(err) => return Err(err),
        };
        Ok((
            xml::parse_firewall_level(&level_xml)?,
            xml::parse_firewall_dos(&dos_xml)?,
        ))
    }

    async fn fetch_upnp_xml_once(&self) -> Result<String, RouterError> {
        let html = self
            .prime_menu_view_with_params(VIEW_UPNP, VIEW_MENU3_PARAMS)
            .await
            .map_err(map_security_privilege_err)?;
        check_view_markers(&html, &[DATA_UPNP, "OBJ_UPNPCONFIG_ID", "id=\"LocalUPnP\""])?;

        let body = self
            .get_menu_data_once(DATA_UPNP, &[], false, None)
            .await
            .map_err(map_security_privilege_err)?;
        check_xml_object_access(&body, "<OBJ_UPNPCONFIG_ID")?;
        Ok(body)
    }

    async fn fetch_upnp_raw(&self) -> Result<UpnpConfigRaw, RouterError> {
        let xml_body = match self.fetch_upnp_xml_once().await {
            Ok(body) => body,
            Err(RouterError::SessionExpired) => {
                self.reauthenticate().await?;
                self.fetch_upnp_xml_once().await?
            }
            Err(err) => return Err(err),
        };
        xml::parse_upnp_config(&xml_body)
    }

    pub(super) async fn fetch_router_security_state(
        &self,
    ) -> Result<RouterSecurityState, RouterError> {
        let dmz = self.fetch_dmz_raw().await?.config;
        let (level_raw, dos_raw) = self.fetch_firewall_raw().await?;
        let upnp = self.fetch_upnp_raw().await?.config;

        Ok(RouterSecurityState {
            dmz,
            firewall: FirewallConfig {
                enabled: level_raw.enabled,
                level: level_raw.level,
                dos_enabled: dos_raw.enabled,
                dos_threshold: dos_raw.threshold,
            },
            upnp,
        })
    }

    pub(super) async fn apply_dmz_config(&self, payload: DmzPayload) -> Result<(), RouterError> {
        let validated = security::validate_dmz_payload(&payload)?;
        let existing = self.fetch_dmz_raw().await?;
        let fields = build_dmz_update_fields(&existing, &validated);

        let maybe_body = self
            .post_primed_menu_data_with_view_params(
                VIEW_DMZ,
                VIEW_MENU3_PARAMS,
                DATA_DMZ,
                &fields,
                false,
            )
            .await
            .map_err(map_security_privilege_err)?;
        if let Some(body) = maybe_body {
            xml::check_xml_error(&body)?;
        }
        Ok(())
    }

    pub(super) async fn apply_firewall_config(
        &self,
        payload: FirewallConfigPayload,
    ) -> Result<(), RouterError> {
        let validated = security::validate_firewall_config_payload(&payload)?;
        let (level_raw, dos_raw) = self.fetch_firewall_raw().await?;

        let level_fields = build_firewall_level_fields(&level_raw, &validated);
        let maybe_level_body = self
            .post_primed_menu_data_with_view_params(
                VIEW_FIREWALL,
                VIEW_MENU3_PARAMS,
                DATA_FIREWALL_LEVEL,
                &level_fields,
                false,
            )
            .await
            .map_err(map_security_privilege_err)?;
        if let Some(body) = maybe_level_body {
            xml::check_xml_error(&body)?;
        }

        // Re-prime firewall view to obtain a fresh _sessionTOKEN before posting Anti-DoS.
        let _ = self
            .prime_menu_view_with_params(VIEW_FIREWALL, VIEW_MENU3_PARAMS)
            .await
            .map_err(map_security_privilege_err)?;

        let dos_fields = build_firewall_dos_fields(&dos_raw, &validated);
        let maybe_dos_body = self
            .post_primed_menu_data_with_view_params(
                VIEW_FIREWALL,
                VIEW_MENU3_PARAMS,
                DATA_FIREWALL_DOS,
                &dos_fields,
                false,
            )
            .await
            .map_err(map_security_privilege_err)?;
        if let Some(body) = maybe_dos_body {
            xml::check_xml_error(&body)?;
        }
        Ok(())
    }

    pub(super) async fn apply_upnp_config(
        &self,
        payload: UpnpConfigPayload,
    ) -> Result<(), RouterError> {
        let validated = security::validate_upnp_config_payload(&payload)?;
        let existing = self.fetch_upnp_raw().await?;
        let fields = build_upnp_update_fields(&existing, &validated);

        let maybe_body = self
            .post_primed_menu_data_with_view_params(
                VIEW_UPNP,
                VIEW_MENU3_PARAMS,
                DATA_UPNP,
                &fields,
                false,
            )
            .await
            .map_err(map_security_privilege_err)?;
        if let Some(body) = maybe_body {
            xml::check_xml_error(&body)?;
        }
        Ok(())
    }

    async fn prime_url_filter_view_once(&self) -> Result<(), RouterError> {
        let html = self
            .prime_menu_view_with_params(VIEW_FILTER_CRITERIA, VIEW_MENU3_PARAMS)
            .await
            .map_err(map_security_privilege_err)?;
        check_view_markers(
            &html,
            &[
                DATA_FILTER_GLOBAL,
                DATA_URL_FILTER,
                "id=\"URLFilter\"",
                "OBJ_FWURL_ID",
            ],
        )
    }

    async fn prime_url_filter_view(&self) -> Result<(), RouterError> {
        match self.prime_url_filter_view_once().await {
            Ok(()) => Ok(()),
            Err(RouterError::SessionExpired) => {
                self.reauthenticate().await?;
                self.prime_url_filter_view_once().await
            }
            Err(err) => Err(err),
        }
    }

    async fn fetch_url_filter_global_xml_once(&self) -> Result<String, RouterError> {
        self.prime_url_filter_view_once().await?;
        let global_xml = self
            .get_menu_data_once(DATA_FILTER_GLOBAL, &[], false, None)
            .await
            .map_err(map_security_privilege_err)?;
        check_xml_object_access(&global_xml, "<OBJ_FWBASE_ID")?;
        Ok(global_xml)
    }

    async fn fetch_url_filter_rules_xml_once(&self) -> Result<String, RouterError> {
        self.prime_url_filter_view_once().await?;
        let rules_xml = self
            .get_menu_data_once(DATA_URL_FILTER, &[], false, None)
            .await
            .map_err(map_security_privilege_err)?;
        check_xml_object_access(&rules_xml, "<OBJ_FWURL_ID")?;
        Ok(rules_xml)
    }

    async fn fetch_url_filter_xml_once(&self) -> Result<(String, String), RouterError> {
        self.prime_url_filter_view_once().await?;

        let global_xml = self
            .get_menu_data_once(DATA_FILTER_GLOBAL, &[], false, None)
            .await
            .map_err(map_security_privilege_err)?;
        check_xml_object_access(&global_xml, "<OBJ_FWBASE_ID")?;

        let rules_xml = self
            .get_menu_data_once(DATA_URL_FILTER, &[], false, None)
            .await
            .map_err(map_security_privilege_err)?;
        check_xml_object_access(&rules_xml, "<OBJ_FWURL_ID")?;

        Ok((global_xml, rules_xml))
    }

    pub(super) async fn fetch_url_filter_state(&self) -> Result<UrlFilterState, RouterError> {
        let (global_xml, rules_xml) = match self.fetch_url_filter_xml_once().await {
            Ok(pair) => pair,
            Err(RouterError::SessionExpired) => {
                self.reauthenticate().await?;
                self.fetch_url_filter_xml_once().await?
            }
            Err(err) => return Err(err),
        };
        let global = xml::parse_url_filter_global(&global_xml)?;
        let rules = xml::parse_url_filter_rules(&rules_xml)?;
        Ok(UrlFilterState {
            enabled: global.url_filter_enabled,
            mode: global.url_filter_mode,
            rules,
        })
    }

    pub(super) async fn apply_url_filter_policy(
        &self,
        payload: UrlFilterPolicyPayload,
    ) -> Result<(), RouterError> {
        let global_xml = match self.fetch_url_filter_global_xml_once().await {
            Ok(xml_body) => xml_body,
            Err(RouterError::SessionExpired) => {
                self.reauthenticate().await?;
                self.fetch_url_filter_global_xml_once().await?
            }
            Err(err) => return Err(err),
        };
        let global = xml::parse_url_filter_global(&global_xml)?;
        let fields = build_url_filter_policy_fields(&global, &payload);

        let maybe_body = self
            .post_primed_menu_data_with_view_params(
                VIEW_FILTER_CRITERIA,
                VIEW_MENU3_PARAMS,
                DATA_FILTER_GLOBAL,
                &fields,
                false,
            )
            .await
            .map_err(map_security_privilege_err)?;
        if let Some(body) = maybe_body {
            xml::check_xml_error(&body)?;
        }
        Ok(())
    }

    pub(super) async fn apply_url_filter_rule(
        &self,
        payload: UrlFilterRulePayload,
    ) -> Result<(), RouterError> {
        let validated = security::validate_url_filter_rule_payload(&payload)?;
        self.prime_url_filter_view().await?;
        let fields = build_url_filter_rule_save_fields(&validated);

        let maybe_body = self
            .post_primed_menu_data_with_view_params(
                VIEW_FILTER_CRITERIA,
                VIEW_MENU3_PARAMS,
                DATA_URL_FILTER,
                &fields,
                false,
            )
            .await
            .map_err(map_security_privilege_err)?;
        if let Some(body) = maybe_body {
            xml::check_xml_error(&body)?;
        }
        Ok(())
    }

    pub(super) async fn remove_url_filter_rule(&self, id: &str) -> Result<(), RouterError> {
        let validated_id = security::validate_url_filter_rule_id(id)?;
        let rules_xml = match self.fetch_url_filter_rules_xml_once().await {
            Ok(xml_body) => xml_body,
            Err(RouterError::SessionExpired) => {
                self.reauthenticate().await?;
                self.fetch_url_filter_rules_xml_once().await?
            }
            Err(err) => return Err(err),
        };
        let rules = xml::parse_url_filter_rules(&rules_xml)?;
        let existing = rules.iter().find(|r| r.id == validated_id);
        let fields = build_url_filter_rule_delete_fields(&validated_id, existing);

        let maybe_body = self
            .post_primed_menu_data_with_view_params(
                VIEW_FILTER_CRITERIA,
                VIEW_MENU3_PARAMS,
                DATA_URL_FILTER,
                &fields,
                false,
            )
            .await
            .map_err(map_security_privilege_err)?;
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
    use crate::models::{DmzConfig, UpnpConfig};

    #[test]
    fn dmz_firewall_and_upnp_fields_match_zte_schema() {
        let dmz_raw = DmzConfigRaw {
            inst_id: "IGD.FWDMZ.FWDMZ1".into(),
            config: DmzConfig {
                enabled: false,
                internal_client: "192.168.1.50".into(),
                wan_interface: "DEV.IP.IF3".into(),
            },
        };

        // Disabling with empty client preserves existing IP and WANCViewName
        let disable_map: HashMap<_, _> = build_dmz_update_fields(
            &dmz_raw,
            &DmzPayload {
                enabled: false,
                internal_client: String::new(),
            },
        )
        .into_iter()
        .collect();
        assert_eq!(disable_map.get("Enable").map(String::as_str), Some("0"));
        assert_eq!(
            disable_map.get("WANCViewName").map(String::as_str),
            Some("DEV.IP.IF3")
        );
        assert_eq!(
            disable_map.get("InternalClient").map(String::as_str),
            Some("192.168.1.50")
        );

        let fw_level = FirewallLevelRaw {
            inst_id: "IGD".into(),
            enabled: true,
            level: FirewallLevel::High,
        };
        let fw_dos = FirewallDosRaw {
            inst_id: "IGD".into(),
            enabled: true,
            threshold: 100,
        };
        let fw_payload = FirewallConfigPayload {
            enabled: true,
            level: FirewallLevel::Medium,
            dos_enabled: true,
            dos_threshold: 250,
        };

        let level_map: HashMap<_, _> = build_firewall_level_fields(&fw_level, &fw_payload)
            .into_iter()
            .collect();
        assert_eq!(level_map.get("Enable").map(String::as_str), Some("1"));
        // ZTE firmware wire enum for Medium is "Middle"
        assert_eq!(level_map.get("Level").map(String::as_str), Some("Middle"));

        let dos_map: HashMap<_, _> = build_firewall_dos_fields(&fw_dos, &fw_payload)
            .into_iter()
            .collect();
        assert_eq!(dos_map.get("Enable").map(String::as_str), Some("1"));
        assert_eq!(dos_map.get("Threshold").map(String::as_str), Some("250"));

        let upnp_raw = UpnpConfigRaw {
            inst_id: "IGD".into(),
            config: UpnpConfig {
                enabled: false,
                advertisement_period_minutes: 30,
                ttl: 4,
            },
        };
        let upnp_map: HashMap<_, _> = build_upnp_update_fields(
            &upnp_raw,
            &UpnpConfigPayload {
                enabled: true,
                advertisement_period_minutes: 60,
                ttl: 8,
            },
        )
        .into_iter()
        .collect();
        assert_eq!(upnp_map.get("EnableUPnPIGD").map(String::as_str), Some("1"));
        assert_eq!(upnp_map.get("ADPeriod").map(String::as_str), Some("60"));
        assert_eq!(upnp_map.get("TTL").map(String::as_str), Some("8"));
    }

    #[test]
    fn security_access_checks_distinguish_timeout_and_privilege_denial() {
        let timeout = "<ajax_response_xml_root><IF_ERRORSTR>SessionTimeout</IF_ERRORSTR></ajax_response_xml_root>";
        assert_eq!(
            check_view_markers(timeout, &[DATA_DMZ]),
            Err(RouterError::SessionExpired)
        );
        assert_eq!(
            check_xml_object_access(timeout, "<OBJ_FWDMZ_ID"),
            Err(RouterError::SessionExpired)
        );

        assert!(matches!(
            check_view_markers("<html>Access Denied</html>", &[DATA_DMZ]),
            Err(RouterError::UnsupportedPrivilege(_))
        ));
        assert!(matches!(
            check_xml_object_access(
                "<ajax_response_xml_root><IF_ERRORSTR>FAIL</IF_ERRORSTR></ajax_response_xml_root>",
                "<OBJ_UPNPCONFIG_ID"
            ),
            Err(RouterError::UnsupportedPrivilege(_))
        ));
    }

    #[test]
    fn url_filter_policy_preserves_mac_filter_and_rules_use_luquid_fields() {
        let global = UrlFilterGlobalRaw {
            inst_id: "IGD".into(),
            mac_filter_enable: "1".into(),
            mac_filter_target: "Permit".into(),
            url_filter_enabled: false,
            url_filter_mode: UrlFilterMode::Blacklist,
        };
        let policy_map: HashMap<_, _> = build_url_filter_policy_fields(
            &global,
            &UrlFilterPolicyPayload {
                enabled: true,
                mode: UrlFilterMode::Whitelist,
            },
        )
        .into_iter()
        .collect();
        assert_eq!(
            policy_map.get("IF_ACTION").map(String::as_str),
            Some("Apply")
        );
        assert_eq!(policy_map.get("_InstID").map(String::as_str), Some("IGD"));
        assert_eq!(
            policy_map.get("MacFilterEnable").map(String::as_str),
            Some("1")
        );
        assert_eq!(
            policy_map.get("MacFilterTarget").map(String::as_str),
            Some("Permit")
        );
        assert_eq!(
            policy_map.get("UrlFilterEnable").map(String::as_str),
            Some("1")
        );
        assert_eq!(
            policy_map.get("UrlFilterTarget").map(String::as_str),
            Some("1")
        );

        let create_map: HashMap<_, _> = build_url_filter_rule_save_fields(&UrlFilterRulePayload {
            id: None,
            name: "Block Ads".into(),
            url: "ads.example.org".into(),
        })
        .into_iter()
        .collect();
        assert_eq!(
            create_map.get("IF_ACTION").map(String::as_str),
            Some("Apply")
        );
        assert_eq!(
            create_map
                .get("OBJ_FWURL_ID._OBJ_InstID")
                .map(String::as_str),
            Some("-1")
        );
        assert_eq!(
            create_map.get("OBJ_FWURL_ID.Name").map(String::as_str),
            Some("Block Ads")
        );
        assert_eq!(
            create_map.get("OBJ_FWURL_ID.Url").map(String::as_str),
            Some("ads.example.org")
        );

        let existing = UrlFilterRule {
            id: "IGD.FWURL2".into(),
            name: "Block Tracker".into(),
            url: "tracker.example.net".into(),
        };
        let del_map: HashMap<_, _> =
            build_url_filter_rule_delete_fields("IGD.FWURL2", Some(&existing))
                .into_iter()
                .collect();
        assert_eq!(del_map.get("IF_ACTION").map(String::as_str), Some("Delete"));
        assert_eq!(
            del_map.get("OBJ_FWURL_ID._OBJ_InstID").map(String::as_str),
            Some("IGD.FWURL2")
        );
        assert_eq!(
            del_map.get("OBJ_FWURL_ID.Name").map(String::as_str),
            Some("Block Tracker")
        );
        assert_eq!(
            del_map.get("OBJ_FWURL_ID.Url").map(String::as_str),
            Some("tracker.example.net")
        );
    }
}
