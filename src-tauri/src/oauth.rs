use serde::{Deserialize, Serialize};
use std::collections::HashMap;
use rand::{distributions::Alphanumeric, Rng};
use tiny_http::{Response, Server};
use url::Url;

// Loopback URI for OAuth redirect
const REDIRECT_URI: &str = "http://127.0.0.1:14234";

#[derive(Debug, Serialize, Deserialize)]
pub struct OAuthTokens {
    pub access_token: String,
    pub refresh_token: Option<String>,
    pub expires_in: Option<u64>,
    pub email: Option<String>,
}

#[tauri::command]
pub async fn start_oauth_flow(app: tauri::AppHandle, provider: String) -> Result<OAuthTokens, String> {
    if provider != "google" {
        return Err("Only Google OAuth is currently supported".to_string());
    }

    let state_str: String = rand::thread_rng()
        .sample_iter(&Alphanumeric)
        .take(32)
        .map(char::from)
        .collect();

    let client_id = std::env::var("GOOGLE_CLIENT_ID")
        .unwrap_or_else(|_| option_env!("GOOGLE_CLIENT_ID").unwrap_or("YOUR_GOOGLE_CLIENT_ID").to_string());
    let client_secret = std::env::var("GOOGLE_CLIENT_SECRET")
        .unwrap_or_else(|_| option_env!("GOOGLE_CLIENT_SECRET").unwrap_or("YOUR_GOOGLE_CLIENT_SECRET").to_string());

    // 1. Construct the authorization URL
    // We request full Mail access and Drive access (to read/write reports)
    let auth_url = format!(
        "https://accounts.google.com/o/oauth2/v2/auth?client_id={}&redirect_uri={}&response_type=code&scope=https://mail.google.com/ https://www.googleapis.com/auth/drive https://www.googleapis.com/auth/calendar email profile&access_type=offline&prompt=consent&state={}",
        client_id, REDIRECT_URI, state_str
    );

    // 2. Open the user's default browser
    use tauri_plugin_opener::OpenerExt;
    app.opener().open_url(&auth_url, None::<&str>).map_err(|e| e.to_string())?;

    // 3. Spin up a temporary local loopback server to catch the redirect
    let server = Server::http("127.0.0.1:14234").map_err(|e| e.to_string())?;

    // Block with a timeout in a separate thread so we don't freeze the app
    let state_str_clone = state_str.clone();
    let auth_code = tauri::async_runtime::spawn_blocking(move || -> Result<String, String> {
        let timeout = std::time::Duration::from_secs(120); // 2 minute timeout
        
        match server.recv_timeout(timeout) {
            Ok(Some(request)) => {
                let url_str = format!("http://localhost{}", request.url());
                if let Ok(parsed_url) = Url::parse(&url_str) {
                    let query_pairs: HashMap<_, _> = parsed_url.query_pairs().into_owned().collect();
                    if let Some(code) = query_pairs.get("code") {
                        // Verify CSRF state
                        if let Some(returned_state) = query_pairs.get("state") {
                            if returned_state != &state_str_clone {
                                let response = Response::from_string("OAuth Error: State mismatch. Possible CSRF attack.");
                                request.respond(response).ok();
                                return Err("OAuth failed: State mismatch (CSRF protection)".to_string());
                            }
                        } else {
                            let response = Response::from_string("OAuth Error: Missing state parameter.");
                            request.respond(response).ok();
                            return Err("OAuth failed: Missing state parameter".to_string());
                        }

                        let response = Response::from_string("Success! You can close this window and return to Project Ledger.");
                        request.respond(response).ok();
                        return Ok(code.clone());
                    } else if let Some(error) = query_pairs.get("error") {
                        let response = Response::from_string(format!("OAuth Error: {}", error));
                        request.respond(response).ok();
                        return Err(format!("OAuth failed: {}", error));
                    }
                }
                
                let response = Response::from_string("OAuth Error: Invalid callback URL.");
                request.respond(response).ok();
                Err("OAuth failed: Invalid request received.".to_string())
            }
            Ok(None) => Err("OAuth failed: Timed out waiting for browser (2 minutes).".to_string()),
            Err(e) => Err(format!("OAuth server error: {}", e))
        }
    }).await.map_err(|e| e.to_string())??;

    // 4. Exchange the authorization code for access and refresh tokens
    let client = reqwest::Client::new();
    let mut params = HashMap::new();
    params.insert("client_id", client_id.as_str());
    params.insert("client_secret", client_secret.as_str());
    params.insert("code", auth_code.as_str());
    params.insert("grant_type", "authorization_code");
    params.insert("redirect_uri", REDIRECT_URI);

    let res = client
        .post("https://oauth2.googleapis.com/token")
        .form(&params)
        .send()
        .await
        .map_err(|e| format!("Failed to request token: {}", e))?;

    if !res.status().is_success() {
        let err_text = res.text().await.unwrap_or_default();
        return Err(format!("Token exchange failed: {}", err_text));
    }

    let token_data: serde_json::Value = res.json().await.map_err(|e| e.to_string())?;
    
    // We can also fetch the user's email profile to display in the app
    let access_token = token_data["access_token"].as_str().unwrap_or("").to_string();
    let refresh_token = token_data["refresh_token"].as_str().map(|s| s.to_string());
    let expires_in = token_data["expires_in"].as_u64();

    let profile_res = client
        .get("https://www.googleapis.com/oauth2/v2/userinfo")
        .bearer_auth(&access_token)
        .send()
        .await;

    let mut email_address = None;
    if let Ok(pres) = profile_res {
        if let Ok(profile_data) = pres.json::<serde_json::Value>().await {
            email_address = profile_data["email"].as_str().map(|s| s.to_string());
        }
    }

    let tokens = OAuthTokens {
        access_token,
        refresh_token,
        expires_in,
        email: email_address,
    };

    Ok(tokens)
}

/// Refresh the Google OAuth access token using a refresh token
pub async fn refresh_google_token(refresh_token: &str) -> Result<(String, u64), String> {
    let client_id = std::env::var("GOOGLE_CLIENT_ID")
        .unwrap_or_else(|_| option_env!("GOOGLE_CLIENT_ID").unwrap_or("YOUR_GOOGLE_CLIENT_ID").to_string());
    let client_secret = std::env::var("GOOGLE_CLIENT_SECRET")
        .unwrap_or_else(|_| option_env!("GOOGLE_CLIENT_SECRET").unwrap_or("YOUR_GOOGLE_CLIENT_SECRET").to_string());

    let client = reqwest::Client::new();
    let mut params = HashMap::new();
    params.insert("client_id", client_id.as_str());
    params.insert("client_secret", client_secret.as_str());
    params.insert("refresh_token", refresh_token);
    params.insert("grant_type", "refresh_token");

    let res = client
        .post("https://oauth2.googleapis.com/token")
        .form(&params)
        .send()
        .await
        .map_err(|e| format!("Failed to request refresh token: {}", e))?;

    if !res.status().is_success() {
        let err_text = res.text().await.unwrap_or_default();
        return Err(format!("Token refresh failed: {}", err_text));
    }

    let token_data: serde_json::Value = res.json().await.map_err(|e| e.to_string())?;
    
    let access_token = token_data["access_token"].as_str().unwrap_or("").to_string();
    let expires_in = token_data["expires_in"].as_u64().unwrap_or(3600);

    Ok((access_token, expires_in))
}
