import React, { useState } from "react";
import {
  StyleSheet,
  Text,
  View,
  TextInput,
  Button,
  ActivityIndicator,
  ScrollView,
  SafeAreaView,
} from "react-native";
import { WebView } from "react-native-webview";

export default function App() {
  const [inputUrl, setInputUrl] = useState("https://www.flipkart.com/");
  const [activeUrl, setActiveUrl] = useState(null);
  const [isScraping, setIsScraping] = useState(false);
  const [scrapedData, setScrapedData] = useState(null);
  const [status, setStatus] = useState("");

  const handleScrape = () => {
    if (!inputUrl) return;
    setScrapedData(null);
    setIsScraping(true);
    setStatus("Initializing...");
    setActiveUrl(inputUrl);
  };

  const handleWebViewMessage = (event) => {
    try {
      const data = JSON.parse(event.nativeEvent.data);
      setScrapedData(data);
    } catch (e) {
      console.error("Failed to parse scraped data", e);
      setScrapedData({ error: "Failed to parse data" });
    }
    setIsScraping(false);
    setStatus("Completed");
    setActiveUrl(null); // Stop loading
  };

  const runScraper = `
    (function() {
      function scrape() {
        const data = {
          title: '',
          price: '',
          originalPrice: '',
          discount: '',
          description: '',
          images: [],
          delivery: '',
          offers: [],
          highlights: [],
          rating: '',
          reviews: '',
          specifications: []
        };

        try {
          // 1. Try JSON-LD (Structured Data) - Best source
          const scripts = document.querySelectorAll('script[type="application/ld+json"]');
          scripts.forEach(script => {
            try {
              const json = JSON.parse(script.innerText);
              if (json['@type'] === 'Product' || json['@type'] === 'IndividualProduct') {
                data.title = data.title || json.name;
                data.images = data.images.length ? data.images : (json.image ? (Array.isArray(json.image) ? json.image : [json.image]) : []);
                data.description = data.description || json.description;
                if (json.offers) {
                   data.price = data.price || json.offers.price;
                   data.currency = json.offers.priceCurrency;
                }
                if (json.aggregateRating) {
                   data.rating = json.aggregateRating.ratingValue + ' (' + json.aggregateRating.reviewCount + ' reviews)';
                }
              }
            } catch (e) {}
          });

          // 2. Try Meta Tags (Open Graph)
          if (!data.title) data.title = document.querySelector('meta[property="og:title"]')?.content;
          if (!data.description) data.description = document.querySelector('meta[property="og:description"]')?.content;
          if (data.images.length === 0) {
             const ogImage = document.querySelector('meta[property="og:image"]')?.content;
             if (ogImage) data.images.push(ogImage);
          }

          // 3. Comprehensive DOM Scraping
          
          // Title - Try multiple approaches
          if (!data.title) {
              // Look for h1 or large text near top
              const h1 = document.querySelector('h1');
              const span = document.querySelector('span.VU-ZEz, span.B_NuCI, span.vu-kc0');
              const heading = h1 || span;
              if (heading) data.title = heading.innerText.trim();
              
              // Fallback: Look for any element containing product-like text
              if (!data.title) {
                  const allText = Array.from(document.querySelectorAll('div[class*="col"], span[class*="title"], h1, h2')).find(el => 
                      el.innerText && el.innerText.length > 20 && el.innerText.length < 200
                  );
                  if (allText) data.title = allText.innerText.trim();
              }
          }

          // Price - Search for rupee symbol
          if (!data.price) {
              const allElements = document.querySelectorAll('div, span');
              for (let el of allElements) {
                  const text = el.innerText || el.textContent;
                  if (text && text.includes('₹') && text.length < 30) {
                      const match = text.match(/₹[\\s]*([\\d,]+)/);
                      if (match && !data.price) {
                          data.price = '₹' + match[1];
                          break;
                      }
                  }
              }
          }

          // Original Price & Discount
          const allPriceTexts = Array.from(document.querySelectorAll('div, span')).filter(el => 
              el.innerText && el.innerText.includes('₹')
          );
          allPriceTexts.forEach(el => {
              const text = el.innerText;
              if (text.includes('₹') && text.length < 50) {
                  // Look for strikethrough (original price)
                  const style = window.getComputedStyle(el);
                  if (style.textDecoration.includes('line-through')) {
                      data.originalPrice = text.trim();
                  }
                  // Look for discount percentage
                  if (text.includes('%') && text.includes('off')) {
                      data.discount = text.trim();
                  }
              }
          });

          // Images - Get all product images
          const allImages = Array.from(document.querySelectorAll('img'));
          allImages.forEach(img => {
              if (img.src && 
                  !img.src.includes('logo') && 
                  !img.src.includes('icon') &&
                  img.width > 100 && 
                  img.height > 100) {
                  if (!data.images.includes(img.src)) {
                      data.images.push(img.src);
                  }
              }
          });
          // Limit to first 10 images
          data.images = data.images.slice(0, 10);

          // Bank Offers & Discounts
          const allDivs = document.querySelectorAll('div, li, span');
          allDivs.forEach(el => {
              const text = el.innerText;
              if (!text) return;
              
              // Look for offers
              if ((text.toLowerCase().includes('offer') || 
                   text.toLowerCase().includes('discount') || 
                   text.toLowerCase().includes('bank') ||
                   text.toLowerCase().includes('cashback')) && 
                  text.length > 10 && text.length < 300) {
                  if (!data.offers.includes(text.trim())) {
                      data.offers.push(text.trim());
                  }
              }
          });
          // Limit offers
          data.offers = data.offers.slice(0, 10);

          // Delivery Information
          allDivs.forEach(el => {
              const text = el.innerText;
              if (!text) return;
              
              if ((text.toLowerCase().includes('delivery') || 
                   text.toLowerCase().includes('deliver by')) && 
                  text.length > 5 && text.length < 200) {
                  if (!data.delivery) {
                      data.delivery = text.trim();
                  }
              }
          });

          // Highlights/Key Features
          const lists = document.querySelectorAll('ul li, div[class*="highlight"]');
          lists.forEach(item => {
              const text = item.innerText;
              if (text && text.length > 10 && text.length < 200 && !text.includes('₹')) {
                  if (data.highlights.length < 8) {
                      data.highlights.push(text.trim());
                  }
              }
          });

          // Rating
          if (!data.rating) {
              allDivs.forEach(el => {
                  const text = el.innerText;
                  if (text && (text.includes('★') || text.includes('⭐'))) {
                      const match = text.match(/([\\d.]+)\\s*★/);
                      if (match && !data.rating) {
                          data.rating = text.trim();
                      }
                  }
              });
          }

          // Description - Get from various sources
          if (!data.description) {
              const descEl = document.querySelector('div[class*="description"], div[class*="about"], p');
              if (descEl && descEl.innerText && descEl.innerText.length > 50) {
                  data.description = descEl.innerText.substring(0, 500);
              }
          }

        } catch (e) {
          return { error: e.toString(), stack: e.stack };
        }
        return data;
      }

      // Wait for page to fully load
      setTimeout(function() {
        const result = scrape();
        window.ReactNativeWebView.postMessage(JSON.stringify(result));
      }, 4000);
    })();
    true;
  `;

  return (
    <SafeAreaView style={styles.container}>
      <View style={styles.header}>
        <Text style={styles.headerTitle}>BuyWise</Text>
      </View>

      <View style={styles.inputContainer}>
        <Text style={styles.label}>Enter Flipkart URL:</Text>
        <TextInput
          style={styles.input}
          value={inputUrl}
          onChangeText={setInputUrl}
          placeholder="https://www.flipkart.com/..."
          autoCapitalize="none"
          autoCorrect={false}
        />
        <Button
          title="Scrape Data"
          onPress={handleScrape}
          disabled={isScraping}
        />
      </View>

      {isScraping && (
        <View style={styles.loadingContainer}>
          <ActivityIndicator size="large" color="#2874f0" />
          <Text style={styles.statusText}>{status}</Text>
          <Text style={styles.subStatus}>Running invisible webview...</Text>
        </View>
      )}

      {scrapedData && !isScraping && (
        <View style={styles.resultContainer}>
          <Text style={styles.resultTitle}>Scraped Product Data</Text>
          <ScrollView style={styles.scrollView}>
            {scrapedData.error ? (
              <View>
                <Text style={{ color: "red" }}>Error: {scrapedData.error}</Text>
                {scrapedData.stack && (
                  <Text style={styles.code}>{scrapedData.stack}</Text>
                )}
              </View>
            ) : (
              <View>
                <Text style={styles.fieldLabel}>📦 Product Title:</Text>
                <Text style={styles.fieldValue}>
                  {scrapedData.title || "N/A"}
                </Text>

                <Text style={styles.fieldLabel}>💰 Price:</Text>
                <Text style={styles.fieldValue}>
                  {scrapedData.price || "N/A"}
                </Text>

                {scrapedData.originalPrice && (
                  <>
                    <Text style={styles.fieldLabel}>💸 Original Price:</Text>
                    <Text style={styles.fieldValue}>
                      {scrapedData.originalPrice}
                    </Text>
                  </>
                )}

                {scrapedData.discount && (
                  <>
                    <Text style={styles.fieldLabel}>🏷️ Discount:</Text>
                    <Text style={styles.fieldValue}>
                      {scrapedData.discount}
                    </Text>
                  </>
                )}

                {scrapedData.rating && (
                  <>
                    <Text style={styles.fieldLabel}>⭐ Rating:</Text>
                    <Text style={styles.fieldValue}>{scrapedData.rating}</Text>
                  </>
                )}

                <Text style={styles.fieldLabel}>🚚 Delivery:</Text>
                <Text style={styles.fieldValue}>
                  {scrapedData.delivery || "N/A"}
                </Text>

                <Text style={styles.fieldLabel}>
                  🖼️ Product Images ({scrapedData.images?.length || 0}):
                </Text>
                <ScrollView horizontal style={{ marginVertical: 10 }}>
                  {scrapedData.images?.map((img, i) => (
                    <View
                      key={i}
                      style={{
                        marginRight: 10,
                        width: 80,
                        height: 80,
                        backgroundColor: "#ddd",
                        padding: 5,
                        borderRadius: 4,
                      }}
                    >
                      <Text
                        style={{ fontSize: 7, color: "#666" }}
                        numberOfLines={3}
                      >
                        Image {i + 1}: {img.substring(0, 40)}...
                      </Text>
                    </View>
                  ))}
                </ScrollView>

                <Text style={styles.fieldLabel}>
                  🎁 Bank Offers & Discounts ({scrapedData.offers?.length || 0}
                  ):
                </Text>
                {scrapedData.offers?.slice(0, 8).map((offer, i) => (
                  <Text key={i} style={styles.listItem}>
                    •{" "}
                    {offer.length > 150
                      ? offer.substring(0, 150) + "..."
                      : offer}
                  </Text>
                ))}

                {scrapedData.highlights?.length > 0 && (
                  <>
                    <Text style={styles.fieldLabel}>✨ Highlights:</Text>
                    {scrapedData.highlights.slice(0, 6).map((highlight, i) => (
                      <Text key={i} style={styles.listItem}>
                        • {highlight}
                      </Text>
                    ))}
                  </>
                )}

                <Text style={styles.fieldLabel}>📝 Description:</Text>
                <Text style={styles.fieldValue}>
                  {scrapedData.description?.substring(0, 300) || "N/A"}
                  {scrapedData.description?.length > 300 ? "..." : ""}
                </Text>

                <Text style={styles.fieldLabel}>🔍 Full Data (Debug):</Text>
                <Text style={styles.code}>
                  {JSON.stringify(scrapedData, null, 2).substring(0, 2000)}
                  {JSON.stringify(scrapedData, null, 2).length > 2000
                    ? "\n... (truncated)"
                    : ""}
                </Text>
              </View>
            )}
          </ScrollView>
        </View>
      )}

      {/* Invisible WebView */}
      {isScraping && activeUrl && (
        <View style={{ height: 0, width: 0, overflow: "hidden" }}>
          <WebView
            source={{ uri: activeUrl }}
            onMessage={handleWebViewMessage}
            injectedJavaScript={runScraper}
            onLoadStart={() => setStatus("Loading Page...")}
            onLoadEnd={() => setStatus("Extracting Source Code...")}
            onError={(syntheticEvent) => {
              const { nativeEvent } = syntheticEvent;
              console.warn("WebView error: ", nativeEvent);
              setStatus("Error loading page");
              setIsScraping(false);
            }}
            userAgent="Mozilla/5.0 (Linux; Android 10; K) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/114.0.0.0 Mobile Safari/537.36"
          />
        </View>
      )}
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: "#f5f5f5",
    paddingTop: 30,
  },
  header: {
    padding: 15,
    backgroundColor: "#2874f0",
    alignItems: "center",
  },
  headerTitle: {
    color: "#fff",
    fontSize: 20,
    fontWeight: "bold",
  },
  inputContainer: {
    padding: 20,
    backgroundColor: "#fff",
    elevation: 2,
    marginBottom: 10,
  },
  label: {
    fontSize: 16,
    marginBottom: 8,
    fontWeight: "bold",
    color: "#333",
  },
  input: {
    borderWidth: 1,
    borderColor: "#ccc",
    borderRadius: 4,
    padding: 10,
    marginBottom: 12,
    backgroundColor: "#fff",
  },
  loadingContainer: {
    padding: 40,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "#fff",
    margin: 20,
    borderRadius: 8,
    elevation: 2,
  },
  statusText: {
    marginTop: 15,
    fontSize: 18,
    fontWeight: "600",
    color: "#333",
  },
  subStatus: {
    marginTop: 5,
    color: "#666",
  },
  resultContainer: {
    flex: 1,
    padding: 20,
    backgroundColor: "#fff",
    margin: 10,
    borderRadius: 8,
    elevation: 2,
  },
  resultTitle: {
    fontSize: 18,
    fontWeight: "bold",
    marginBottom: 5,
    color: "#333",
  },
  resultSubtitle: {
    fontSize: 14,
    color: "#666",
    marginBottom: 10,
  },
  fieldLabel: {
    fontSize: 14,
    fontWeight: "bold",
    marginTop: 10,
    color: "#444",
  },
  fieldValue: {
    fontSize: 14,
    color: "#333",
    marginBottom: 5,
  },
  listItem: {
    fontSize: 13,
    color: "#555",
    marginLeft: 10,
    marginBottom: 2,
  },
  scrollView: {
    flex: 1,
    backgroundColor: "#f9f9f9",
    padding: 10,
    borderWidth: 1,
    borderColor: "#eee",
    borderRadius: 4,
  },
  code: {
    fontFamily: "monospace",
    fontSize: 10,
    color: "#333",
    marginTop: 10,
  },
});
