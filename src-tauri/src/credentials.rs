use serde::{Deserialize, Serialize};
use std::fs;
use tauri::Manager;

/// IMAP/SMTP credential set for a single email account.
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct EmailCredentials {
    pub email: String,
    pub imap_host: String,
    pub imap_port: u16,
    pub smtp_host: String,
    pub smtp_port: u16,
    pub username: String,
    pub password: String,
    #[serde(default)]
    pub is_oauth: Option<bool>,
    #[serde(default)]
    pub refresh_token: Option<String>,
    #[serde(default)]
    pub expires_at: Option<u64>,
}

/// Lightweight status for the frontend (never exposes the password).
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct CredentialStatus {
    pub configured: bool,
    pub email: Option<String>,
    pub imap_host: Option<String>,
    pub smtp_host: Option<String>,
}

fn get_creds_path(app: &tauri::AppHandle) -> Result<std::path::PathBuf, String> {
    let app_dir = app.path().app_data_dir().map_err(|e| e.to_string())?;
    if !app_dir.exists() {
        fs::create_dir_all(&app_dir).map_err(|e| e.to_string())?;
    }
    Ok(app_dir.join("credentials.json"))
}

/// Save email credentials to the local app data dir.
#[tauri::command]
pub async fn save_credentials(
    app: tauri::AppHandle,
    credentials: EmailCredentials,
) -> Result<(), String> {
    let path = get_creds_path(&app)?;
    let value = serde_json::to_string_pretty(&credentials).map_err(|e| e.to_string())?;
    fs::write(path, value).map_err(|e| format!("Failed to save credentials: {}", e))?;
    Ok(())
}

/// Get stored credentials from the local app data dir.
#[tauri::command]
pub async fn get_credentials(app: tauri::AppHandle) -> Result<Option<EmailCredentials>, String> {
    let path = get_creds_path(&app)?;
    if !path.exists() {
        return Ok(None);
    }
    
    let value = fs::read_to_string(&path).map_err(|e| format!("Failed to read credentials: {}", e))?;
    let mut creds: EmailCredentials = serde_json::from_str(&value).map_err(|e| format!("Failed to parse credentials: {}", e))?;
    
    // Auto-refresh OAuth token if expired or unknown expiration
    let now = std::time::SystemTime::now().duration_since(std::time::UNIX_EPOCH).unwrap().as_secs();
    let needs_refresh = match creds.expires_at {
        Some(exp) => now + 300 >= exp, // refresh 5 mins before expiry
        None => true, // unknown expiry, refresh to be safe
    };

    if creds.is_oauth.unwrap_or(false) && needs_refresh {
        if let Some(ref_token) = &creds.refresh_token {
            match crate::oauth::refresh_google_token(ref_token).await {
                Ok((new_access, expires_in)) => {
                    creds.password = new_access;
                    creds.expires_at = Some(now + expires_in);
                    // Save back to file
                    let updated_value = serde_json::to_string_pretty(&creds).unwrap();
                    fs::write(&path, updated_value).ok();
                }
                Err(e) => {
                    eprintln!("Warning: Failed to refresh OAuth token: {}", e);
                }
            }
        }
    }

    Ok(Some(creds))
}

/// Check if credentials are configured (returns safe status without password).
#[tauri::command]
pub async fn get_credential_status(app: tauri::AppHandle) -> Result<CredentialStatus, String> {
    let creds = get_credentials(app).await?;
    match creds {
        Some(c) => {
            Ok(CredentialStatus {
                configured: true,
                email: Some(c.email),
                imap_host: Some(c.imap_host),
                smtp_host: Some(c.smtp_host),
            })
        }
        None => Ok(CredentialStatus {
            configured: false,
            email: None,
            imap_host: None,
            smtp_host: None,
        }),
    }
}

/// Delete stored credentials.
#[tauri::command]
pub async fn delete_credentials(app: tauri::AppHandle) -> Result<(), String> {
    let path = get_creds_path(&app)?;
    if path.exists() {
        let _ = fs::remove_file(path);
    }
    Ok(())
}
