use serde::{Deserialize, Serialize};
use serde_json::json;

#[derive(Serialize, Deserialize, Debug)]
pub struct CalendarEvent {
    pub id: String,
    pub summary: Option<String>,
    pub description: Option<String>,
    pub start: Option<EventDateTime>,
    pub end: Option<EventDateTime>,
    #[serde(rename = "hangoutLink")]
    pub hangout_link: Option<String>,
}

#[derive(Serialize, Deserialize, Debug)]
pub struct EventDateTime {
    pub date: Option<String>,
    #[serde(rename = "dateTime")]
    pub date_time: Option<String>,
    #[serde(rename = "timeZone")]
    pub time_zone: Option<String>,
}

#[derive(Deserialize)]
struct CalendarListResponse {
    items: Vec<CalendarEvent>,
}

#[tauri::command]
pub async fn get_calendar_events(app: tauri::AppHandle, time_min: Option<String>, max_results: Option<i32>) -> Result<Vec<CalendarEvent>, String> {
    let token = crate::gdrive::get_access_token(&app).await?;
    let client = reqwest::Client::new();
    
    // Default to current time if not provided
    let min = time_min.unwrap_or_else(|| chrono::Utc::now().to_rfc3339());
    let max_r = max_results.unwrap_or(20);
    
    let url = format!(
        "https://www.googleapis.com/calendar/v3/calendars/primary/events?timeMin={}&maxResults={}&singleEvents=true&orderBy=startTime",
        urlencoding::encode(&min), max_r
    );
    
    let res = client.get(&url)
        .bearer_auth(token)
        .send().await.map_err(|e| e.to_string())?;
        
    if !res.status().is_success() {
        return Err(format!("Calendar API Error: {}", res.status()));
    }
    
    let list: CalendarListResponse = res.json().await.map_err(|e| e.to_string())?;
    Ok(list.items)
}

#[tauri::command]
pub async fn create_calendar_event(
    app: tauri::AppHandle,
    summary: String,
    description: String,
    start_time: String,
    end_time: String,
    create_meet: bool,
) -> Result<String, String> {
    let token = crate::gdrive::get_access_token(&app).await?;
    let client = reqwest::Client::new();
    
    let mut event_json = json!({
        "summary": summary,
        "description": description,
        "start": { "dateTime": start_time },
        "end": { "dateTime": end_time }
    });
    
    if create_meet {
        let req_id = uuid::Uuid::new_v4().to_string();
        event_json["conferenceData"] = json!({
            "createRequest": {
                "requestId": req_id,
                "conferenceSolutionKey": { "type": "hangoutsMeet" }
            }
        });
    }
    
    let url = if create_meet {
        "https://www.googleapis.com/calendar/v3/calendars/primary/events?conferenceDataVersion=1"
    } else {
        "https://www.googleapis.com/calendar/v3/calendars/primary/events"
    };
    
    let res = client.post(url)
        .bearer_auth(token)
        .json(&event_json)
        .send().await.map_err(|e| e.to_string())?;
        
    if !res.status().is_success() {
        let err_text = res.text().await.unwrap_or_default();
        return Err(format!("Calendar API Error: {}", err_text));
    }
    
    let created: CalendarEvent = res.json().await.map_err(|e| e.to_string())?;
    
    if let Some(link) = created.hangout_link {
        Ok(format!("Event created successfully! Meet link: {}", link))
    } else {
        Ok("Event created successfully.".to_string())
    }
}
