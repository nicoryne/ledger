use serde::{Deserialize, Serialize};
use std::env;
use std::fs::File;
use std::io::Write;

#[derive(Debug, Serialize, Deserialize)]
pub struct GDriveFile {
    pub id: String,
    pub name: String,
    #[serde(rename = "mimeType")]
    pub mime_type: String,
}

#[derive(Debug, Deserialize)]
struct GDriveListResponse {
    files: Vec<GDriveFile>,
}

pub async fn get_access_token(app: &tauri::AppHandle) -> Result<String, String> {
    let creds = crate::credentials::get_credentials(app.clone())
        .await?
        .ok_or("No OAuth credentials configured. Please connect your Google account in Integrations.")?;

    if creds.is_oauth != Some(true) {
        return Err("Google Drive requires an OAuth connection.".to_string());
    }

    Ok(creds.password)
}

pub async fn create_gdrive_file(app: &tauri::AppHandle, name: &str, content: &str) -> Result<String, String> {
    let token = get_access_token(app).await?;
    let client = reqwest::Client::new();
    
    let metadata = serde_json::json!({
        "name": name,
        "mimeType": "text/plain"
    });
    
    let part_metadata = reqwest::multipart::Part::text(metadata.to_string())
        .mime_str("application/json").unwrap();
    let part_media = reqwest::multipart::Part::text(content.to_string())
        .mime_str("text/plain").unwrap();

    let form = reqwest::multipart::Form::new()
        .part("metadata", part_metadata)
        .part("file", part_media);

    let res = client.post("https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart")
        .bearer_auth(token)
        .multipart(form)
        .send().await.map_err(|e| e.to_string())?;

    if !res.status().is_success() {
        return Err(format!("GDrive API Error: {}", res.status()));
    }
    
    Ok("File created successfully in Google Drive.".to_string())
}

#[tauri::command]
pub async fn list_gdrive_files(
    app: tauri::AppHandle,
    search_query: Option<String>,
) -> Result<Vec<GDriveFile>, String> {
    let token = get_access_token(&app).await?;

    let supported_mimes = [
        "application/vnd.google-apps.document",
        "application/vnd.google-apps.spreadsheet",
        "application/pdf",
        "text/csv",
        "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
        "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        "image/png",
        "image/jpeg",
        "image/webp",
        "image/gif",
    ];

    let mime_query = supported_mimes
        .iter()
        .map(|m| format!("mimeType = '{}'", m))
        .collect::<Vec<_>>()
        .join(" or ");

    let mut q = format!("trashed=false and ({})", mime_query);

    if let Some(sq) = search_query {
        if !sq.trim().is_empty() {
            let escaped_sq = sq.replace("'", "\\'");
            q.push_str(&format!(" and name contains '{}'", escaped_sq));
        }
    }

    let client = reqwest::Client::new();
    let res = client
        .get("https://www.googleapis.com/drive/v3/files")
        .query(&[
            ("q", q.as_str()),
            ("orderBy", "modifiedTime desc"),
            ("pageSize", "50"),
            ("fields", "files(id, name, mimeType)"),
        ])
        .bearer_auth(token)
        .send()
        .await
        .map_err(|e| e.to_string())?;

    if !res.status().is_success() {
        return Err(format!("Google Drive API Error: {}", res.status()));
    }

    let list_response: GDriveListResponse = res.json().await.map_err(|e| e.to_string())?;
    Ok(list_response.files)
}

#[tauri::command]
pub async fn download_gdrive_file(
    app: tauri::AppHandle,
    id: String,
    name: String,
    mime_type: String,
) -> Result<String, String> {
    let token = get_access_token(&app).await?;
    let client = reqwest::Client::new();

    let is_gdoc = mime_type == "application/vnd.google-apps.document";
    let is_gsheet = mime_type == "application/vnd.google-apps.spreadsheet";

    let (url, mut filename) = if is_gdoc {
        (
            format!("https://www.googleapis.com/drive/v3/files/{}/export?mimeType=application/vnd.openxmlformats-officedocument.wordprocessingml.document", id),
            format!("{}.docx", name)
        )
    } else if is_gsheet {
        (
            format!("https://www.googleapis.com/drive/v3/files/{}/export?mimeType=application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", id),
            format!("{}.xlsx", name)
        )
    } else {
        (
            format!("https://www.googleapis.com/drive/v3/files/{}?alt=media", id),
            name.clone()
        )
    };

    // Sanitize filename to prevent OS path issues
    filename = filename.replace(|c: char| !c.is_ascii_alphanumeric() && c != '.', "_");

    let res = client
        .get(&url)
        .bearer_auth(token)
        .send()
        .await
        .map_err(|e| e.to_string())?;

    if !res.status().is_success() {
        let err_text = res.text().await.unwrap_or_default();
        return Err(format!("Failed to download file: {}", err_text));
    }

    let bytes = res.bytes().await.map_err(|e| e.to_string())?;

    // Save to OS temp directory
    let temp_dir = env::temp_dir();
    let file_path = temp_dir.join(&filename);

    let mut file = File::create(&file_path).map_err(|e| format!("Failed to create local file: {}", e))?;
    file.write_all(&bytes).map_err(|e| format!("Failed to write local file: {}", e))?;

    Ok(file_path.to_string_lossy().to_string())
}
