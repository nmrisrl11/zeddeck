use crate::error::RouterError;
use crate::models::{
    DhcpState, DhcpStaticLease, DhcpStaticLeasePayload, WifiRadioRfConfig, WifiRadioRfPayload,
};
use crate::security;

use super::xml::WifiRadioRfRaw;
use super::{
    VIEW_MENU3_PARAMS, VIEW_WLAN_BASIC, ZteF670lAdapter, check_view_markers_or_err,
    check_xml_objects_or_err, xml,
};

const VIEW_LAN_MGR_IPV4: &str = "lanMgrIpv4";
const DATA_DHCP_BASIC_CFG: &str = "Localnet_LanMgrIpv4_DHCPBasicCfg_lua.lua";
const DATA_DHCP_STATIC_RULE: &str = "Localnet_LanMgrIpv4_DHCPStaticRule_lua.lua";
const DATA_WLAN_BASIC_ADCONF: &str = "wlan_wlanbasicadconf_lua.lua";

const DHCP_PRIVILEGE_MSG: &str =
    "DHCP configuration requires a superadmin (adminpldt) router account on ZTE F670L firmware.";
const WIFI_RF_PRIVILEGE_MSG: &str =
    "Manual Wi-Fi RF controls are not available for this router account on ZTE F670L firmware.";

fn map_dhcp_privilege_err(err: RouterError) -> RouterError {
    match err {
        RouterError::UnsupportedPrivilege(_) => {
            RouterError::UnsupportedPrivilege(DHCP_PRIVILEGE_MSG.into())
        }
        other => other,
    }
}

fn map_wifi_rf_privilege_err(err: RouterError) -> RouterError {
    match err {
        RouterError::UnsupportedPrivilege(_) => {
            RouterError::UnsupportedPrivilege(WIFI_RF_PRIVILEGE_MSG.into())
        }
        other => other,
    }
}

fn check_dhcp_view_access(html: &str) -> Result<(), RouterError> {
    check_view_markers_or_err(
        html,
        &[
            DATA_DHCP_STATIC_RULE,
            DATA_DHCP_BASIC_CFG,
            "OBJ_DHCPBIND_ID",
        ],
        DHCP_PRIVILEGE_MSG,
    )
}

fn check_dhcp_data_access(body: &str, expected_object: &str) -> Result<(), RouterError> {
    check_xml_objects_or_err(body, &[expected_object], DHCP_PRIVILEGE_MSG)
}

fn check_wifi_rf_data_access(body: &str) -> Result<(), RouterError> {
    check_xml_objects_or_err(body, &["<OBJ_WLANSETTING_ID"], WIFI_RF_PRIVILEGE_MSG)
}

/// Builds the exact captured form fields for `Localnet_LanMgrIpv4_DHCPStaticRule_lua.lua`
/// (`IF_ACTION=Apply` or `IF_ACTION=Delete`).
fn build_dhcp_static_lease_fields(
    action: &str,
    inst_id: &str,
    mac_address: &str,
    ip_address: &str,
    name: &str,
) -> Vec<(String, String)> {
    vec![
        ("IF_ACTION".into(), action.into()),
        ("_InstID".into(), inst_id.into()),
        ("MACAddr".into(), mac_address.into()),
        ("IPAddr".into(), ip_address.into()),
        ("Name".into(), name.into()),
        ("Btn_cancel_DHCPStaticRule".into(), String::new()),
        ("Btn_apply_DHCPStaticRule".into(), String::new()),
    ]
}

fn build_dhcp_static_lease_save_fields(payload: &DhcpStaticLeasePayload) -> Vec<(String, String)> {
    let inst_id = payload.id.as_deref().unwrap_or("-1");
    build_dhcp_static_lease_fields(
        "Apply",
        inst_id,
        &payload.mac_address,
        &payload.ip_address,
        &payload.name,
    )
}

fn build_dhcp_static_lease_delete_fields(lease: &DhcpStaticLease) -> Vec<(String, String)> {
    build_dhcp_static_lease_fields(
        "Delete",
        &lease.id,
        &lease.mac_address,
        &lease.ip_address,
        &lease.name,
    )
}

/// Builds the exact form fields for `wlan_wlanbasicadconf_lua.lua` (`IF_ACTION=Apply`),
/// preserving untouched `OBJ_WLANSETTING_ID` fields from the router's current configuration
/// and matching ZTE's `hiddenValueChangeByCustom` (`Channel=NULL` when `AutoChannelEnabled=1`).
fn build_wifi_rf_update_fields(
    existing: &WifiRadioRfRaw,
    payload: &WifiRadioRfPayload,
) -> Vec<(String, String)> {
    let (auto_enabled, skip_dfs, channel_wire) = if payload.auto_channel {
        (
            "1",
            if payload.auto_channel_skip_dfs {
                "1"
            } else {
                "0"
            },
            "NULL",
        )
    } else {
        ("0", "0", payload.channel.as_str())
    };

    let mut fields = vec![
        ("IF_ACTION".into(), "Apply".into()),
        ("_InstID".into(), existing.config.id.clone()),
        ("BasicDataRates".into(), existing.basic_data_rates.clone()),
        ("OpDataRates".into(), existing.op_data_rates.clone()),
        ("11nMode".into(), existing.mode_11n.clone()),
        ("GreenField".into(), existing.green_field.clone()),
        ("AutoChannelEnabled".into(), auto_enabled.into()),
        ("AutoChannelSkipDFS".into(), skip_dfs.into()),
        ("Band".into(), existing.band_wire.clone()),
        ("Channel".into(), channel_wire.into()),
        ("SideBand".into(), existing.side_band.clone()),
        ("Standard".into(), existing.config.standard.clone()),
        ("BandWidth".into(), payload.bandwidth.clone()),
    ];

    if let Some(ref mu_mimo) = existing.mu_mimo_enable {
        fields.push(("MUMIMOEnable".into(), mu_mimo.clone()));
    }

    fields.push(("CountryCode".into(), existing.country_code.clone()));
    fields.push(("SGIEnabled".into(), existing.sgi_enabled.clone()));
    fields.push(("BeaconInterval".into(), existing.beacon_interval.clone()));
    fields.push(("TxPower".into(), format!("{}%", payload.tx_power_percent)));
    fields.push(("PreambleType".into(), existing.preamble_type.clone()));

    fields
}

impl ZteF670lAdapter {
    async fn prime_dhcp_view_once(&self) -> Result<(), RouterError> {
        let html = self
            .prime_menu_view_with_params(VIEW_LAN_MGR_IPV4, VIEW_MENU3_PARAMS)
            .await
            .map_err(map_dhcp_privilege_err)?;
        check_dhcp_view_access(&html)
    }

    async fn prime_dhcp_view(&self) -> Result<(), RouterError> {
        match self.prime_dhcp_view_once().await {
            Ok(()) => Ok(()),
            Err(RouterError::SessionExpired) => {
                self.reauthenticate().await?;
                self.prime_dhcp_view_once().await
            }
            Err(err) => Err(err),
        }
    }

    async fn fetch_dhcp_state_xml_once(&self) -> Result<(String, String), RouterError> {
        self.prime_dhcp_view_once().await?;

        let basic_xml = self
            .get_menu_data_once(DATA_DHCP_BASIC_CFG, &[], false, None)
            .await
            .map_err(map_dhcp_privilege_err)?;
        check_dhcp_data_access(&basic_xml, "<OBJ_Br0AndDhcpsHosCfg_ID")?;

        let static_xml = self
            .get_menu_data_once(DATA_DHCP_STATIC_RULE, &[], false, None)
            .await
            .map_err(map_dhcp_privilege_err)?;
        check_dhcp_data_access(&static_xml, "<OBJ_DHCPBIND_ID")?;

        Ok((basic_xml, static_xml))
    }

    pub(super) async fn fetch_dhcp_state(&self) -> Result<DhcpState, RouterError> {
        let (basic_xml, static_xml) = match self.fetch_dhcp_state_xml_once().await {
            Ok(pair) => pair,
            Err(RouterError::SessionExpired) => {
                self.reauthenticate().await?;
                self.fetch_dhcp_state_xml_once().await?
            }
            Err(err) => return Err(err),
        };

        let pool = xml::parse_dhcp_pool_config(&basic_xml)?;
        let static_leases = xml::parse_dhcp_static_leases(&static_xml)?;
        Ok(DhcpState {
            pool,
            static_leases,
        })
    }

    pub(super) async fn apply_dhcp_static_lease(
        &self,
        payload: DhcpStaticLeasePayload,
    ) -> Result<(), RouterError> {
        let validated = security::validate_dhcp_static_lease_payload(&payload)?;
        self.prime_dhcp_view().await?;

        let fields = build_dhcp_static_lease_save_fields(&validated);
        let maybe_body = self
            .post_primed_menu_data_with_view_params(
                VIEW_LAN_MGR_IPV4,
                VIEW_MENU3_PARAMS,
                DATA_DHCP_STATIC_RULE,
                &fields,
                false,
            )
            .await
            .map_err(map_dhcp_privilege_err)?;

        if let Some(body) = maybe_body {
            xml::check_xml_error(&body)?;
        }
        Ok(())
    }

    async fn fetch_dhcp_static_leases_xml_once(&self) -> Result<String, RouterError> {
        self.prime_dhcp_view_once().await?;
        let static_xml = self
            .get_menu_data_once(DATA_DHCP_STATIC_RULE, &[], false, None)
            .await
            .map_err(map_dhcp_privilege_err)?;
        check_dhcp_data_access(&static_xml, "<OBJ_DHCPBIND_ID")?;
        Ok(static_xml)
    }

    async fn fetch_dhcp_static_leases(&self) -> Result<Vec<DhcpStaticLease>, RouterError> {
        let static_xml = match self.fetch_dhcp_static_leases_xml_once().await {
            Ok(xml_body) => xml_body,
            Err(RouterError::SessionExpired) => {
                self.reauthenticate().await?;
                self.fetch_dhcp_static_leases_xml_once().await?
            }
            Err(err) => return Err(err),
        };
        xml::parse_dhcp_static_leases(&static_xml)
    }

    pub(super) async fn remove_dhcp_static_lease(&self, id: &str) -> Result<(), RouterError> {
        let validated_id = security::validate_dhcp_static_lease_id(id)?;
        let static_leases = self.fetch_dhcp_static_leases().await?;
        let existing = static_leases
            .into_iter()
            .find(|lease| lease.id == validated_id)
            .ok_or_else(|| {
                RouterError::ValidationError(
                    "Selected DHCP static lease was not found on the router.".into(),
                )
            })?;

        let fields = build_dhcp_static_lease_delete_fields(&existing);
        let maybe_body = self
            .post_primed_menu_data_with_view_params(
                VIEW_LAN_MGR_IPV4,
                VIEW_MENU3_PARAMS,
                DATA_DHCP_STATIC_RULE,
                &fields,
                false,
            )
            .await
            .map_err(map_dhcp_privilege_err)?;

        if let Some(body) = maybe_body {
            xml::check_xml_error(&body)?;
        }
        Ok(())
    }

    async fn fetch_wifi_rf_xml_once(&self) -> Result<String, RouterError> {
        self.prime_menu_view_with_params(VIEW_WLAN_BASIC, VIEW_MENU3_PARAMS)
            .await
            .map_err(map_wifi_rf_privilege_err)?;
        let body = self
            .get_menu_data_once(DATA_WLAN_BASIC_ADCONF, &[], false, None)
            .await
            .map_err(map_wifi_rf_privilege_err)?;
        check_wifi_rf_data_access(&body)?;
        Ok(body)
    }

    async fn fetch_wifi_rf_raw(&self) -> Result<Vec<WifiRadioRfRaw>, RouterError> {
        let xml_body = match self.fetch_wifi_rf_xml_once().await {
            Ok(body) => body,
            Err(RouterError::SessionExpired) => {
                self.reauthenticate().await?;
                self.fetch_wifi_rf_xml_once().await?
            }
            Err(err) => return Err(err),
        };
        xml::parse_wifi_rf_configs(&xml_body)
    }

    pub(super) async fn fetch_wifi_rf_configs(
        &self,
    ) -> Result<Vec<WifiRadioRfConfig>, RouterError> {
        let raw = self.fetch_wifi_rf_raw().await?;
        Ok(raw.into_iter().map(|entry| entry.config).collect())
    }

    pub(super) async fn apply_wifi_rf_config(
        &self,
        payload: WifiRadioRfPayload,
    ) -> Result<(), RouterError> {
        let validated = security::validate_wifi_rf_payload(&payload)?;
        let raw_radios = self.fetch_wifi_rf_raw().await?;
        let existing = raw_radios
            .iter()
            .find(|r| r.config.id == validated.id)
            .ok_or_else(|| {
                RouterError::ValidationError(
                    "Selected Wi-Fi radio was not found on the router.".into(),
                )
            })?;

        let fields = build_wifi_rf_update_fields(existing, &validated);
        let maybe_body = self
            .post_primed_menu_data_with_view_params(
                VIEW_WLAN_BASIC,
                VIEW_MENU3_PARAMS,
                DATA_WLAN_BASIC_ADCONF,
                &fields,
                true,
            )
            .await
            .map_err(map_wifi_rf_privilege_err)?;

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
    use crate::models::WifiBand;

    #[test]
    fn dhcp_static_lease_fields_match_captured_har_order() {
        let create = DhcpStaticLeasePayload {
            id: None,
            name: "Home NAS".into(),
            mac_address: "02:00:00:00:01:50".into(),
            ip_address: "192.168.1.50".into(),
        };
        let create_fields = build_dhcp_static_lease_save_fields(&create);
        let expected_create: Vec<(String, String)> = vec![
            ("IF_ACTION", "Apply"),
            ("_InstID", "-1"),
            ("MACAddr", "02:00:00:00:01:50"),
            ("IPAddr", "192.168.1.50"),
            ("Name", "Home NAS"),
            ("Btn_cancel_DHCPStaticRule", ""),
            ("Btn_apply_DHCPStaticRule", ""),
        ]
        .into_iter()
        .map(|(k, v)| (k.into(), v.into()))
        .collect();
        assert_eq!(create_fields, expected_create);

        let existing = DhcpStaticLease {
            id: "DEV.V4DHCP.Server.Pool1.Bind1".into(),
            name: "Home NAS".into(),
            mac_address: "02:00:00:00:01:50".into(),
            ip_address: "192.168.1.50".into(),
        };
        let del_fields = build_dhcp_static_lease_delete_fields(&existing);
        assert_eq!(del_fields[0], ("IF_ACTION".into(), "Delete".into()));
        assert_eq!(
            del_fields[1],
            ("_InstID".into(), "DEV.V4DHCP.Server.Pool1.Bind1".into())
        );
        assert_eq!(
            del_fields[2],
            ("MACAddr".into(), "02:00:00:00:01:50".into())
        );
        assert_eq!(del_fields[3], ("IPAddr".into(), "192.168.1.50".into()));
        assert_eq!(del_fields[4], ("Name".into(), "Home NAS".into()));
    }

    #[test]
    fn wifi_rf_update_fields_preserve_untouched_params_and_handle_auto_null() {
        let existing = WifiRadioRfRaw {
            config: WifiRadioRfConfig {
                id: "DEV.WIFI.RD2".into(),
                band: WifiBand::Band5g,
                auto_channel: true,
                auto_channel_skip_dfs: false,
                channel: "36".into(),
                available_channels: vec!["36".into(), "40".into(), "149".into()],
                bandwidth: "80MHz".into(),
                tx_power_percent: 100,
                standard: "a,n,ac".into(),
            },
            band_wire: "5GHz".into(),
            basic_data_rates: "6,9,12,18,24,36,48,54".into(),
            op_data_rates: "6,9,12,18,24,36,48,54".into(),
            mode_11n: "1".into(),
            green_field: "0".into(),
            side_band: "AboveControlChannel".into(),
            mu_mimo_enable: Some("1".into()),
            country_code: "PHI".into(),
            sgi_enabled: "1".into(),
            beacon_interval: "100".into(),
            preamble_type: "0".into(),
        };

        // Auto channel with Skip DFS sets Channel=NULL and preserves untouched fields
        let auto_payload = WifiRadioRfPayload {
            id: "DEV.WIFI.RD2".into(),
            auto_channel: true,
            auto_channel_skip_dfs: true,
            channel: "36".into(),
            bandwidth: "80MHz".into(),
            tx_power_percent: 80,
        };
        let auto_map: HashMap<_, _> = build_wifi_rf_update_fields(&existing, &auto_payload)
            .into_iter()
            .collect();
        assert_eq!(
            auto_map.get("AutoChannelEnabled").map(String::as_str),
            Some("1")
        );
        assert_eq!(
            auto_map.get("AutoChannelSkipDFS").map(String::as_str),
            Some("1")
        );
        assert_eq!(auto_map.get("Channel").map(String::as_str), Some("NULL"));
        assert_eq!(auto_map.get("TxPower").map(String::as_str), Some("80%"));
        assert_eq!(auto_map.get("CountryCode").map(String::as_str), Some("PHI"));
        assert_eq!(
            auto_map.get("BeaconInterval").map(String::as_str),
            Some("100")
        );
        assert_eq!(auto_map.get("MUMIMOEnable").map(String::as_str), Some("1"));

        // Manual channel sets AutoChannelEnabled=0 and explicit Channel
        let manual_payload = WifiRadioRfPayload {
            id: "DEV.WIFI.RD2".into(),
            auto_channel: false,
            auto_channel_skip_dfs: true,
            channel: "149".into(),
            bandwidth: "40MHz".into(),
            tx_power_percent: 60,
        };
        let manual_map: HashMap<_, _> = build_wifi_rf_update_fields(&existing, &manual_payload)
            .into_iter()
            .collect();
        assert_eq!(
            manual_map.get("AutoChannelEnabled").map(String::as_str),
            Some("0")
        );
        assert_eq!(
            manual_map.get("AutoChannelSkipDFS").map(String::as_str),
            Some("0")
        );
        assert_eq!(manual_map.get("Channel").map(String::as_str), Some("149"));
        assert_eq!(
            manual_map.get("BandWidth").map(String::as_str),
            Some("40MHz")
        );
        assert_eq!(manual_map.get("TxPower").map(String::as_str), Some("60%"));
    }

    #[test]
    fn dhcp_and_wifi_rf_access_checks_detect_timeout_and_denial() {
        let valid_view = r#"<span class="form-action">/?_type=menuData&_tag=Localnet_LanMgrIpv4_DHCPStaticRule_lua.lua</span>"#;
        assert!(check_dhcp_view_access(valid_view).is_ok());

        let timeout = "<ajax_response_xml_root><IF_ERRORSTR>SessionTimeout</IF_ERRORSTR></ajax_response_xml_root>";
        assert_eq!(
            check_dhcp_view_access(timeout),
            Err(RouterError::SessionExpired)
        );
        assert_eq!(
            check_dhcp_data_access(timeout, "<OBJ_DHCPBIND_ID"),
            Err(RouterError::SessionExpired)
        );
        assert_eq!(
            check_wifi_rf_data_access(timeout),
            Err(RouterError::SessionExpired)
        );

        assert!(matches!(
            check_dhcp_view_access("<html>Access Denied</html>"),
            Err(RouterError::UnsupportedPrivilege(_))
        ));
        assert!(matches!(
            check_dhcp_data_access(
                "<ajax_response_xml_root><IF_ERRORSTR>FAIL</IF_ERRORSTR></ajax_response_xml_root>",
                "<OBJ_DHCPBIND_ID"
            ),
            Err(RouterError::UnsupportedPrivilege(_))
        ));
        assert!(matches!(
            check_wifi_rf_data_access("<html>Forbidden</html>"),
            Err(RouterError::UnsupportedPrivilege(_))
        ));
    }
}
