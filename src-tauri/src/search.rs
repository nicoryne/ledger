use reqwest::Client;
use scraper::{Html, Selector};
use std::time::Duration;

/// Performs a privacy-respecting web search via DuckDuckGo HTML.
/// Returns a markdown-formatted string of the top results.
pub async fn search_web(query: &str) -> Result<String, String> {
    let client = Client::builder()
        .user_agent("Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36")
        .timeout(Duration::from_secs(10))
        .build()
        .map_err(|e| format!("Failed to build client: {}", e))?;

    let url = format!("https://html.duckduckgo.com/html/?q={}", urlencoding::encode(query));
    
    let response = client.get(&url)
        .send()
        .await
        .map_err(|e| format!("Request failed: {}", e))?;

    if !response.status().is_success() {
        return Err(format!("Search returned error status: {}", response.status()));
    }

    let html_content = response.text().await.map_err(|e| format!("Failed to read response: {}", e))?;
    
    let document = Html::parse_document(&html_content);
    
    // Selectors for html.duckduckgo.com
    let result_selector = Selector::parse(".result").unwrap();
    let title_selector = Selector::parse(".result__title a").unwrap();
    let snippet_selector = Selector::parse(".result__snippet").unwrap();
    let url_selector = Selector::parse(".result__url").unwrap();

    let mut results_md = String::new();
    results_md.push_str(&format!("## Web Search Results for '{}'\n\n", query));
    
    let mut count = 0;
    
    for element in document.select(&result_selector) {
        if count >= 5 {
            break;
        }

        let title = element.select(&title_selector).next()
            .map(|e| e.text().collect::<Vec<_>>().join(" ").trim().to_string())
            .unwrap_or_default();
            
        let mut link = element.select(&title_selector).next()
            .and_then(|e| e.value().attr("href"))
            .unwrap_or("")
            .to_string();
            
        // Duckduckgo wraps urls in a redirect (/l/?uddg=URL), we can parse it if we want,
        // but often the raw url is in .result__url
        if let Some(url_el) = element.select(&url_selector).next() {
            let raw_url = url_el.text().collect::<Vec<_>>().join(" ").trim().to_string();
            if !raw_url.is_empty() {
                link = format!("https://{}", raw_url.trim_start_matches("https://").trim_start_matches("http://"));
            }
        }
            
        let snippet = element.select(&snippet_selector).next()
            .map(|e| e.text().collect::<Vec<_>>().join(" ").trim().to_string())
            .unwrap_or_default();
            
        if !title.is_empty() && !snippet.is_empty() {
            results_md.push_str(&format!("### {}\n", title));
            results_md.push_str(&format!("URL: {}\n", link));
            results_md.push_str(&format!("{}\n\n", snippet));
            count += 1;
        }
    }

    if count == 0 {
        return Ok("No search results found or blocked by captcha.".to_string());
    }

    Ok(results_md)
}
