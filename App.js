import React, { useState } from "react";
import {
  StyleSheet,
  Text,
  View,
  TextInput,
  TouchableOpacity,
  ActivityIndicator,
  ScrollView,
  SafeAreaView,
  StatusBar,
} from "react-native";
import { WebView } from "react-native-webview";

export default function App() {
  const [inputUrl, setInputUrl] = useState("");
  const [activeUrl, setActiveUrl] = useState(null);
  const [isScraping, setIsScraping] = useState(false);
  const [scrapedData, setScrapedData] = useState(null);
  const [status, setStatus] = useState("");

  const normalizeUrl = (url) => {
    const trimmed = (url || "").trim();
    if (!trimmed) return "";
    if (trimmed.startsWith("http://") || trimmed.startsWith("https://"))
      return trimmed;
    return `https://${trimmed}`;
  };

  const handleScrape = () => {
    const normalized = normalizeUrl(inputUrl);
    if (!normalized) return;
    setScrapedData(null);
    setIsScraping(true);
    setStatus("Loading product...");
    setActiveUrl(normalized);
  };

  const handleWebViewMessage = (event) => {
    try {
      const data = JSON.parse(event.nativeEvent.data);
      setScrapedData(data);
    } catch (e) {
      setScrapedData({ error: "Failed to parse data" });
    }
    setIsScraping(false);
    setStatus("Completed");
    setActiveUrl(null);
  };

  // Helper to find best price
  const getBestPrice = (buyingOptions) => {
    if (!buyingOptions || buyingOptions.length === 0) return null;
    
    let bestOption = null;
    let lowestPrice = Infinity;
    
    buyingOptions.forEach(option => {
      if (option.price) {
        // Extract numeric value from price string (e.g., "₹74,999" -> 74999)
        const numericPrice = parseInt(option.price.replace(/[^\d]/g, ''));
        if (numericPrice && numericPrice < lowestPrice) {
          lowestPrice = numericPrice;
          bestOption = option;
        }
      }
    });
    
    return bestOption;
  };

  const runScraper = `
(function () {

  /* ===================== HELPERS ===================== */

  function cleanText(s) {
    return String(s || "")
      .replace(/\\u00a0|\\xa0/g, " ")
      .replace(/\\s+/g, " ")
      .replace(/open(s)? this dropdown menu/gi, "")
      .replace(/see more/gi, "")
      .trim();
  }

  function textOf(el) {
    if (!el) return "";
    return cleanText(el.innerText || el.textContent || "");
  }

  function pickText(selectors, minLen = 1) {
    for (const sel of selectors) {
      const el = document.querySelector(sel);
      const t = textOf(el);
      if (t.length >= minLen) return t;
    }
    return "";
  }

  function looksBlocked() {
    const hay = (
      location.href +
      document.title +
      document.body.innerText
    ).toLowerCase();

    return (
      hay.includes("unusual traffic") ||
      hay.includes("before you continue") ||
      hay.includes("consent.google") ||
      hay.includes("recaptcha")
    );
  }

  /* ===================== FORCE GOOGLE TO LOAD ===================== */

  function forceInteraction() {
    // scroll
    window.scrollTo(0, document.body.scrollHeight);

    // click buying options
    const btn =
      document.querySelector('[aria-label*="Buying"]') ||
      document.querySelector('button');

    if (btn) btn.click();
  }

  /* ===================== SCRAPER ===================== */

  function scrape() {
    forceInteraction();

    const data = {
      title: "",
      price: "",
      rating: "",
      reviewCount: "",
      priceRange: "",
      buyingOptions: [],
      images: [],
      specs: [],
      pageUrl: location.href,
    };

    if (looksBlocked()) {
      return { error: "Google blocked WebView", pageUrl: data.pageUrl };
    }

    /* ---------- TITLE ---------- */
    data.title = pickText([
      'h1',
      '[role="heading"][aria-level="1"]',
      'div[aria-label][role="heading"]'
    ], 3);

    /* ---------- PRICE RANGE ---------- */
    const rangeEl = document.querySelector('[aria-label*="Typically"]');
    if (rangeEl) data.priceRange = textOf(rangeEl);

    /* ---------- GLOBAL PRICE FALLBACK ---------- */
    const bodyPrice = document.body.innerText.match(/₹\\s?[\\d,]{4,}/);
    if (bodyPrice) data.price = bodyPrice[0];

    /* ---------- RATING ---------- */
    const ratingEl = document.querySelector('[aria-label*="star"]');
    if (ratingEl) {
      const txt = ratingEl.getAttribute("aria-label");
      const m = txt && txt.match(/([\\d.]+)\\s*star/);
      if (m) data.rating = m[1];

      const rc = txt.match(/([\\d,]+)\\s*review/);
      if (rc) data.reviewCount = rc[1].replace(/,/g, "");
    }

    /* ---------- BUYING OPTIONS ---------- */
    const cards = document.querySelectorAll('[role="listitem"], [data-merchant-id]');
    cards.forEach(card => {
      if (data.buyingOptions.length >= 10) return;

      const txt = textOf(card);
      const priceMatch = txt.match(/₹\\s*([\\d,]+)/);
      if (!priceMatch) return;

      data.buyingOptions.push({
        seller: txt.split("\\n")[0],
        price: "₹" + priceMatch[1],
      });
    });

    /* ---------- IMAGES ---------- */
    document.querySelectorAll("img").forEach(img => {
      if (
        img.src &&
        img.src.startsWith("http") &&
        !img.src.includes("logo") &&
        data.images.length < 6
      ) {
        data.images.push(img.src);
      }
    });

    /* ---------- SPECS (KEEP YOUR LOGIC) ---------- */
    document.querySelectorAll("table tr").forEach(row => {
      const cells = row.querySelectorAll("th, td");
      if (cells.length >= 2) {
        data.specs.push({
          key: cleanText(cells[0].innerText),
          value: cleanText(cells[1].innerText),
        });
      }
    });

    return data;
  }

  /* ===================== RETRY LOOP ===================== */

  let tries = 0;
  const MAX = 60;

  const timer = setInterval(() => {
    tries++;
    const result = scrape();

    if (
      result.error ||
      result.title ||
      result.buyingOptions.length ||
      tries >= MAX
    ) {
      clearInterval(timer);
      window.ReactNativeWebView.postMessage(JSON.stringify(result));
    }
  }, 1200);

})();
true;
`;


  const bestPrice = scrapedData?.buyingOptions ? getBestPrice(scrapedData.buyingOptions) : null;

  return (
    <SafeAreaView style={styles.container}>
      <StatusBar barStyle="light-content" backgroundColor="#1a73e8" />

      <View style={styles.header}>
        <Text style={styles.headerTitle}>🔍 BuyWise</Text>
        <Text style={styles.headerSubtitle}>Smart Shopping Assistant</Text>
      </View>

      <View style={styles.card}>
        <Text style={styles.cardLabel}>Product URL</Text>
        <TextInput
          style={styles.input}
          value={inputUrl}
          onChangeText={setInputUrl}
          placeholder="Paste Google Shopping product link..."
          placeholderTextColor="#999"
          autoCapitalize="none"
          autoCorrect={false}
        />
        <TouchableOpacity
          style={[styles.button, isScraping && styles.buttonDisabled]}
          onPress={handleScrape}
          disabled={isScraping}
          activeOpacity={0.8}
        >
          <Text style={styles.buttonText}>
            {isScraping ? "Analyzing..." : "Analyze Product"}
          </Text>
        </TouchableOpacity>
      </View>

      {isScraping && (
        <View style={styles.loadingCard}>
          <ActivityIndicator size="large" color="#1a73e8" />
          <Text style={styles.loadingText}>{status}</Text>
          <Text style={styles.loadingSubtext}>
            Extracting specs and prices...
          </Text>
        </View>
      )}

      {scrapedData && !isScraping && (
        <ScrollView
          style={styles.resultsContainer}
          showsVerticalScrollIndicator={false}
        >
          {scrapedData.error ? (
            <View style={styles.errorCard}>
              <Text style={styles.errorTitle}>❌ Error</Text>
              <Text style={styles.errorText}>{scrapedData.error}</Text>
            </View>
          ) : (
            <>
              {scrapedData.title ? (
                <View style={styles.dataCard}>
                  <Text style={styles.productTitle}>{scrapedData.title}</Text>
                  {scrapedData.rating ? (
                    <View style={styles.ratingRow}>
                      <Text style={styles.ratingBadge}>
                        ⭐ {scrapedData.rating}
                      </Text>
                      {scrapedData.reviewCount ? (
                        <Text style={styles.reviewText}>
                          {scrapedData.reviewCount.toLocaleString()} reviews
                        </Text>
                      ) : null}
                    </View>
                  ) : null}
                  {scrapedData.priceRange ? (
                    <Text style={styles.priceRange}>{scrapedData.priceRange}</Text>
                  ) : null}
                </View>
              ) : null}

              {bestPrice ? (
                <View style={styles.bestPriceCard}>
                  <View style={styles.bestPriceHeader}>
                    <Text style={styles.bestPriceLabel}>🏆 BEST PRICE</Text>
                    <Text style={styles.bestPriceValue}>{bestPrice.price}</Text>
                  </View>
                  <Text style={styles.bestPriceSeller}>
                    From: {bestPrice.seller}
                  </Text>
                  {bestPrice.availability ? (
                    <Text style={styles.bestPriceStock}>
                      ✅ {bestPrice.availability}
                    </Text>
                  ) : null}
                  {bestPrice.delivery ? (
                    <Text style={styles.bestPriceDelivery}>
                      🚚 {bestPrice.delivery}
                    </Text>
                  ) : null}
                </View>
              ) : null}

              {scrapedData.colors?.length ? (
                <View style={styles.dataCard}>
                  <Text style={styles.dataTitle}>🎨 AVAILABLE COLORS</Text>
                  <View style={styles.chipContainer}>
                    {scrapedData.colors.slice(0, 15).map((color, i) => (
                      <View key={i} style={styles.chip}>
                        <Text style={styles.chipText}>{color}</Text>
                      </View>
                    ))}
                  </View>
                </View>
              ) : null}

              {scrapedData.storageOptions?.length ? (
                <View style={styles.dataCard}>
                  <Text style={styles.dataTitle}>💾 STORAGE OPTIONS</Text>
                  <View style={styles.chipContainer}>
                    {scrapedData.storageOptions.map((storage, i) => (
                      <View key={i} style={styles.storageChip}>
                        <Text style={styles.storageChipText}>{storage}</Text>
                      </View>
                    ))}
                  </View>
                </View>
              ) : null}

              {scrapedData.description ? (
                <View style={styles.dataCard}>
                  <Text style={styles.dataTitle}>📝 DESCRIPTION</Text>
                  <Text style={styles.descriptionText}>
                    {scrapedData.description}
                  </Text>
                </View>
              ) : null}

              {scrapedData.buyingOptions?.length ? (
                <View style={styles.dataCard}>
                  <Text style={styles.dataTitle}>
                    🛒 ALL BUYING OPTIONS ({scrapedData.buyingOptions.length})
                  </Text>
                  {scrapedData.buyingOptions.map((option, i) => (
                    <View key={i} style={styles.buyingCard}>
                      <View style={styles.buyingHeader}>
                        <Text style={styles.sellerName}>{option.seller}</Text>
                        <Text style={styles.buyingPrice}>{option.price}</Text>
                      </View>
                      {option.originalPrice ? (
                        <Text style={styles.originalPrice}>
                          Was: {option.originalPrice}
                        </Text>
                      ) : null}
                      {option.description ? (
                        <Text style={styles.buyingDesc} numberOfLines={2}>
                          {option.description}
                        </Text>
                      ) : null}
                      <View style={styles.buyingFooter}>
                        {option.availability ? (
                          <Text style={styles.stockText}>
                            ✅ {option.availability}
                          </Text>
                        ) : null}
                        {option.rating ? (
                          <Text style={styles.sellerRating}>
                            ⭐ {option.rating}
                          </Text>
                        ) : null}
                      </View>
                      {option.delivery ? (
                        <Text style={styles.deliveryText}>
                          🚚 {option.delivery}
                        </Text>
                      ) : null}
                    </View>
                  ))}
                </View>
              ) : null}

              {scrapedData.specs?.length ? (
                <View style={styles.dataCard}>
                  <Text style={styles.dataTitle}>
                    📋 SPECIFICATIONS ({scrapedData.specs.length})
                  </Text>
                  {scrapedData.specs.map((s, i) => (
                    <View key={i} style={styles.specRow}>
                      <Text style={styles.specKey}>{s.key}</Text>
                      <Text style={styles.specValue}>{s.value}</Text>
                    </View>
                  ))}
                </View>
              ) : null}

              {scrapedData.features?.length ? (
                <View style={styles.dataCard}>
                  <Text style={styles.dataTitle}>✨ KEY FEATURES</Text>
                  <View style={styles.chipContainer}>
                    {scrapedData.features.map((feature, i) => (
                      <View key={i} style={styles.featureChip}>
                        <Text style={styles.featureChipText}>{feature}</Text>
                      </View>
                    ))}
                  </View>
                </View>
              ) : null}

              {scrapedData.images?.length ? (
                <View style={styles.dataCard}>
                  <Text style={styles.dataTitle}>
                    🖼️ IMAGES ({scrapedData.images.length})
                  </Text>
                  <ScrollView horizontal showsHorizontalScrollIndicator={false}>
                    {scrapedData.images.map((img, i) => (
                      <View key={i} style={styles.imagePlaceholder}>
                        <Text style={styles.imageText}>📷 {i + 1}</Text>
                      </View>
                    ))}
                  </ScrollView>
                </View>
              ) : null}

              <View style={[styles.dataCard, styles.debugCard]}>
                <Text style={styles.dataTitle}>🔍 DEBUG DATA</Text>
                <Text style={styles.debugText}>
                  {JSON.stringify(scrapedData, null, 2).substring(0, 1000)}...
                </Text>
              </View>
            </>
          )}
        </ScrollView>
      )}

      {isScraping && activeUrl && (
        <View style={{ height: 0, width: 0, overflow: "hidden" }}>
          <WebView
            source={{ uri: activeUrl }}
            onMessage={handleWebViewMessage}
            injectedJavaScript={runScraper}
            onLoadStart={() => setStatus("Loading page...")}
            onLoadEnd={() => setStatus("Extracting data...")}
            onHttpError={(syntheticEvent) => {
              const { statusCode } = syntheticEvent.nativeEvent || {};
              setScrapedData({
                error: `HTTP error (${statusCode || "unknown"})`,
              });
              setIsScraping(false);
              setActiveUrl(null);
            }}
            onError={(syntheticEvent) => {
              const msg =
                syntheticEvent?.nativeEvent?.description || "Error loading page";
              setScrapedData({ error: msg });
              setIsScraping(false);
              setActiveUrl(null);
            }}
            originWhitelist={["*"]}
            javaScriptEnabled
            domStorageEnabled
            cacheEnabled
            userAgent="Mozilla/5.0 (Linux; Android 11; Pixel 5) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Mobile Safari/537.36"
          />
        </View>
      )}
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: "#f5f7fa",
  },
  header: {
    backgroundColor: "#1a73e8",
    paddingVertical: 20,
    paddingHorizontal: 20,
    borderBottomLeftRadius: 20,
    borderBottomRightRadius: 20,
    shadowColor: "#000",
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.1,
    shadowRadius: 8,
    elevation: 5,
  },
  headerTitle: {
    fontSize: 28,
    fontWeight: "bold",
    color: "#fff",
    marginBottom: 4,
  },
  headerSubtitle: {
    fontSize: 14,
    color: "#e3f2fd",
    opacity: 0.9,
  },
  card: {
    backgroundColor: "#fff",
    margin: 16,
    padding: 20,
    borderRadius: 16,
    shadowColor: "#000",
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.08,
    shadowRadius: 12,
    elevation: 3,
  },
  cardLabel: {
    fontSize: 14,
    fontWeight: "600",
    color: "#666",
    marginBottom: 8,
    textTransform: "uppercase",
    letterSpacing: 0.5,
  },
  input: {
    borderWidth: 1,
    borderColor: "#e0e0e0",
    borderRadius: 12,
    padding: 14,
    fontSize: 15,
    color: "#333",
    backgroundColor: "#fafafa",
    marginBottom: 16,
  },
  button: {
    backgroundColor: "#1a73e8",
    paddingVertical: 16,
    borderRadius: 12,
    alignItems: "center",
    shadowColor: "#1a73e8",
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.3,
    shadowRadius: 8,
    elevation: 4,
  },
  buttonDisabled: {
    backgroundColor: "#ccc",
    shadowOpacity: 0,
  },
  buttonText: {
    color: "#fff",
    fontSize: 16,
    fontWeight: "bold",
    letterSpacing: 0.5,
  },
  loadingCard: {
    backgroundColor: "#fff",
    margin: 16,
    padding: 40,
    borderRadius: 16,
    alignItems: "center",
    shadowColor: "#000",
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.08,
    shadowRadius: 12,
    elevation: 3,
  },
  loadingText: {
    marginTop: 16,
    fontSize: 18,
    fontWeight: "600",
    color: "#333",
  },
  loadingSubtext: {
    marginTop: 6,
    fontSize: 14,
    color: "#999",
  },
  resultsContainer: {
    flex: 1,
    paddingHorizontal: 16,
  },
  dataCard: {
    backgroundColor: "#fff",
    padding: 16,
    borderRadius: 12,
    marginBottom: 12,
    shadowColor: "#000",
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.05,
    shadowRadius: 4,
    elevation: 2,
  },
  bestPriceCard: {
    backgroundColor: "#4caf50",
    padding: 18,
    borderRadius: 16,
    marginBottom: 12,
    shadowColor: "#4caf50",
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.3,
    shadowRadius: 8,
    elevation: 6,
  },
  bestPriceHeader: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    marginBottom: 8,
  },
  bestPriceLabel: {
    fontSize: 14,
    fontWeight: "800",
    color: "#fff",
    letterSpacing: 1,
  },
  bestPriceValue: {
    fontSize: 28,
    fontWeight: "bold",
    color: "#fff",
  },
  bestPriceSeller: {
    fontSize: 14,
    color: "#fff",
    marginBottom: 4,
    opacity: 0.95,
  },
  bestPriceStock: {
    fontSize: 12,
    color: "#fff",
    marginTop: 4,
    fontWeight: "600",
  },
  bestPriceDelivery: {
    fontSize: 12,
    color: "#fff",
    marginTop: 2,
    opacity: 0.9,
  },
  productTitle: {
    fontSize: 20,
    fontWeight: "bold",
    color: "#333",
    marginBottom: 8,
  },
  ratingRow: {
    flexDirection: "row",
    alignItems: "center",
    marginBottom: 8,
  },
  ratingBadge: {
    backgroundColor: "#fbbc04",
    color: "#fff",
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 6,
    fontSize: 14,
    fontWeight: "bold",
    marginRight: 8,
  },
  reviewText: {
    fontSize: 13,
    color: "#666",
  },
  priceRange: {
    fontSize: 16,
    color: "#1a73e8",
    fontWeight: "600",
  },
  dataTitle: {
    fontSize: 12,
    fontWeight: "700",
    color: "#666",
    marginBottom: 12,
    textTransform: "uppercase",
    letterSpacing: 0.5,
  },
  chipContainer: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 8,
  },
  chip: {
    backgroundColor: "#e3f2fd",
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 16,
    marginRight: 6,
    marginBottom: 6,
  },
  chipText: {
    fontSize: 12,
    color: "#1565c0",
    fontWeight: "500",
  },
  storageChip: {
    backgroundColor: "#f3e5f5",
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: 8,
    marginRight: 8,
    marginBottom: 8,
    borderWidth: 1,
    borderColor: "#ab47bc",
  },
  storageChipText: {
    fontSize: 13,
    color: "#6a1b9a",
    fontWeight: "600",
  },
  featureChip: {
    backgroundColor: "#e8f5e9",
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 12,
    marginRight: 6,
    marginBottom: 6,
  },
  featureChipText: {
    fontSize: 11,
    color: "#2e7d32",
    fontWeight: "500",
  },
  descriptionText: {
    fontSize: 14,
    color: "#666",
    lineHeight: 22,
  },
  buyingCard: {
    backgroundColor: "#f8f9fa",
    padding: 14,
    borderRadius: 10,
    marginBottom: 10,
    borderLeftWidth: 4,
    borderLeftColor: "#1a73e8",
  },
  buyingHeader: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    marginBottom: 6,
  },
  sellerName: {
    fontSize: 15,
    fontWeight: "bold",
    color: "#333",
    flex: 1,
  },
  buyingPrice: {
    fontSize: 18,
    fontWeight: "bold",
    color: "#1a73e8",
  },
  originalPrice: {
    fontSize: 12,
    color: "#999",
    textDecorationLine: "line-through",
    marginBottom: 4,
  },
  buyingDesc: {
    fontSize: 12,
    color: "#666",
    marginBottom: 6,
  },
  buyingFooter: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    marginTop: 4,
  },
  stockText: {
    fontSize: 11,
    color: "#2e7d32",
    fontWeight: "500",
  },
  sellerRating: {
    fontSize: 11,
    color: "#fbbc04",
    fontWeight: "600",
  },
  deliveryText: {
    fontSize: 11,
    color: "#1565c0",
    marginTop: 4,
  },
  specRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    paddingVertical: 10,
    borderBottomWidth: 1,
    borderBottomColor: "#f0f0f0",
  },
  specKey: {
    flex: 1,
    fontSize: 13,
    color: "#555",
    fontWeight: "600",
    paddingRight: 12,
  },
  specValue: {
    flex: 1,
    fontSize: 13,
    color: "#333",
    textAlign: "right",
  },
  imagePlaceholder: {
    width: 80,
    height: 80,
    backgroundColor: "#f0f0f0",
    borderRadius: 8,
    marginRight: 8,
    justifyContent: "center",
    alignItems: "center",
    borderWidth: 1,
    borderColor: "#e0e0e0",
  },
  imageText: {
    fontSize: 12,
    color: "#999",
  },
  debugCard: {
    backgroundColor: "#263238",
    marginBottom: 20,
  },
  debugText: {
    fontSize: 10,
    color: "#80cbc4",
    fontFamily: "monospace",
    lineHeight: 14,
  },
  errorCard: {
    backgroundColor: "#ffebee",
    padding: 20,
    borderRadius: 12,
    borderLeftWidth: 4,
    borderLeftColor: "#f44336",
  },
  errorTitle: {
    fontSize: 16,
    fontWeight: "bold",
    color: "#c62828",
    marginBottom: 8,
  },
  errorText: {
    fontSize: 14,
    color: "#d32f2f",
  },
});