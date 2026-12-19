use serde::ser::SerializeStruct;
use serde::{Serialize, Serializer};
use thiserror::Error;

/// Structured, user-safe error type returned across Tauri IPC boundaries.
///
/// Security invariant: Never include passwords, `KeyPassphrase`, `login_token`,
/// `_sessionTOKEN`, or `SID`/`Set-Cookie` values in any error variant message.
#[derive(Debug, Clone, PartialEq, Eq, Error)]
pub enum RouterError {
    #[error("Invalid gateway address: {0}")]
    InvalidGateway(String),

    #[error("Could not reach router: {0}")]
    Unreachable(String),

    #[error("Invalid username or password. Check your credentials and try again.")]
    InvalidCredentials,

    #[error("Router session is locked: {0}")]
    SessionLocked(String),

    #[error("Router session expired. Please reconnect.")]
    SessionExpired,

    #[error("This router account does not have permission for that action: {0}")]
    UnsupportedPrivilege(String),

    #[error("Unsupported router model or firmware: {0}")]
    UnsupportedRouter(String),

    #[error("Not supported on this router model or firmware: {0}")]
    UnsupportedFeature(String),

    #[error("Validation error: {0}")]
    ValidationError(String),

    #[error("Failed to parse router response: {0}")]
    ParseError(String),

    #[error("OS keychain error: {0}")]
    KeychainError(String),

    #[error("Router communication error: {0}")]
    HttpError(String),
}

impl RouterError {
    /// Stable machine-readable error code for frontend IPC handling.
    const fn code(&self) -> &'static str {
        match self {
            Self::InvalidGateway(_) => "invalidGateway",
            Self::Unreachable(_) => "unreachable",
            Self::InvalidCredentials => "invalidCredentials",
            Self::SessionLocked(_) => "sessionLocked",
            Self::SessionExpired => "sessionExpired",
            Self::UnsupportedPrivilege(_) => "unsupportedPrivilege",
            Self::UnsupportedRouter(_) => "unsupportedRouter",
            Self::UnsupportedFeature(_) => "unsupportedFeature",
            Self::ValidationError(_) => "validationError",
            Self::ParseError(_) => "parseError",
            Self::KeychainError(_) => "keychainError",
            Self::HttpError(_) => "httpError",
        }
    }
}

impl Serialize for RouterError {
    fn serialize<S>(&self, serializer: S) -> Result<S::Ok, S::Error>
    where
        S: Serializer,
    {
        let mut state = serializer.serialize_struct("RouterError", 2)?;
        state.serialize_field("code", self.code())?;
        state.serialize_field("message", &self.to_string())?;
        state.end()
    }
}

impl From<reqwest::Error> for RouterError {
    fn from(err: reqwest::Error) -> Self {
        if err.is_timeout() {
            return Self::Unreachable("Connection timed out while contacting the router.".into());
        }
        if err.is_connect() {
            return Self::Unreachable(
                "Could not connect to the router on the local network.".into(),
            );
        }
        if let Some(status) = err.status() {
            return Self::HttpError(format!("Router returned HTTP status {}.", status.as_u16()));
        }
        Self::HttpError("Unexpected network error while communicating with the router.".into())
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn serializes_with_code_and_message() {
        let err = RouterError::InvalidCredentials;
        let json = serde_json::to_value(&err).expect("RouterError should serialize");
        assert_eq!(json["code"], "invalidCredentials");
        assert!(
            json["message"]
                .as_str()
                .is_some_and(|m| m.contains("Invalid username or password"))
        );
    }

    #[test]
    fn serializes_payload_variants_consistently() {
        let err = RouterError::InvalidGateway("public IPs are not allowed".into());
        let json = serde_json::to_value(&err).expect("RouterError should serialize");
        assert_eq!(json["code"], "invalidGateway");
        assert_eq!(
            json["message"],
            "Invalid gateway address: public IPs are not allowed"
        );
    }

    #[test]
    fn serializes_unsupported_router_and_feature_variants() {
        let unsupported_router =
            RouterError::UnsupportedRouter("Detected unknown gateway web panel.".into());
        let router_json =
            serde_json::to_value(&unsupported_router).expect("UnsupportedRouter should serialize");
        assert_eq!(router_json["code"], "unsupportedRouter");
        assert_eq!(
            router_json["message"],
            "Unsupported router model or firmware: Detected unknown gateway web panel."
        );

        let unsupported_feature =
            RouterError::UnsupportedFeature("PON optical diagnostics unavailable.".into());
        let feature_json = serde_json::to_value(&unsupported_feature)
            .expect("UnsupportedFeature should serialize");
        assert_eq!(feature_json["code"], "unsupportedFeature");
        assert_eq!(
            feature_json["message"],
            "Not supported on this router model or firmware: PON optical diagnostics unavailable."
        );
    }
}
