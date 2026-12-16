"use client";

import { useEffect, useRef, useState } from "react";
import type { FormEvent } from "react";
import Image from "next/image";

import Icon from "@/components/ui/Icon";
import {
  searchShoppingProducts,
  type ChatResponse,
  type ShoppingOffer,
  type ShoppingProduct,
  type ShoppingSearchResponse,
  type ShoppingSource,
} from "@/lib/api";

interface Props {
  connected: boolean;
  searchConfigured: boolean;
  voiceAssistedMode: boolean;
  onSendToChat: (message: string) => Promise<ChatResponse>;
}

export default function SmartShoppingPanel({
  connected,
  searchConfigured,
  voiceAssistedMode,
  onSendToChat,
}: Props) {
  const [query, setQuery] = useState("");
  const [searchedQuery, setSearchedQuery] = useState("");
  const [searchResult, setSearchResult] = useState<ShoppingSearchResponse | null>(null);
  const [selectedId, setSelectedId] = useState("");
  const [searching, setSearching] = useState(false);
  const [sendingToChat, setSendingToChat] = useState(false);
  const [chatReply, setChatReply] = useState("");
  const [error, setError] = useState("");
  const searchController = useRef<AbortController | null>(null);

  useEffect(() => () => {
    searchController.current?.abort();
  }, []);

  const submitSearch = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const searchTerm = query.trim();
    if (!connected || !searchConfigured || searchTerm.length < 2 || searching) return;

    searchController.current?.abort();
    const controller = new AbortController();
    searchController.current = controller;
    setSearching(true);
    setError("");
    setSearchResult(null);
    setSelectedId("");
    setChatReply("");
    setSearchedQuery(searchTerm);

    try {
      const result = await searchShoppingProducts(searchTerm, controller.signal);
      setSearchResult(result);
    } catch (searchError) {
      if (!controller.signal.aborted) {
        setError(searchError instanceof Error ? searchError.message : "Could not search products.");
      }
    } finally {
      if (searchController.current === controller) {
        searchController.current = null;
        setSearching(false);
      }
    }
  };

  const selectProduct = async (product: ShoppingProduct) => {
    setSelectedId(product.id);
    setError("");
    setChatReply("");

    if (voiceAssistedMode) {
      window.location.assign(product.link);
      return;
    }

    if (!connected || sendingToChat) return;
    const offers = product.offers
      .map((offer) => `${offer.site}: ${offer.price}${offer.total ? ` (total ${offer.total})` : ""}`)
      .join("; ");
    const productMessage = [
      `Help me with this product: ${product.name}.`,
      `Search query: ${searchedQuery}.`,
      `Price: ${product.price}.`,
      offers ? `Retailer offers: ${offers}.` : "",
      product.specifications.length
        ? `Specifications: ${product.specifications.join(", ")}.`
        : "",
      product.user_rating ? `User rating: ${product.user_rating}.` : "",
      product.platform_rating ? `Platform rating: ${product.platform_rating}.` : "",
      product.warranty ? `Warranty: ${product.warranty}.` : "",
      `Product link: ${product.link}`,
    ].filter(Boolean).join(" ");

    setSendingToChat(true);
    try {
      const result = await onSendToChat(productMessage);
      setChatReply(result.reply);
    } catch (sendError) {
      setError(sendError instanceof Error ? sendError.message : "Could not send this product to FRIDAY chat.");
    } finally {
      setSendingToChat(false);
    }
  };

  const products: ShoppingProduct[] = searchResult?.products ?? [];
  const sources: ShoppingSource[] = searchResult?.sources ?? [];
  const selectedProduct = products.find((product) => product.id === selectedId);
  const bestMatchProduct = products.find(
    (product) => product.id === searchResult?.best_match_id,
  );

  return (
    <section className="feature-page">
      <div className="feature-eyebrow">LIVE PRODUCT SEARCH</div>
      <h1>Smart Shopping</h1>
      <p className="feature-intro">
        Search Google-grounded product listings, compare prices across retailers, and let Gemini select the closest match.
      </p>

      <form className="shopping-search-form" onSubmit={(event) => void submitSearch(event)}>
        <label className="field-label" htmlFor="shopping-query">What are you looking for?</label>
        <div className="shopping-search-controls">
          <input
            id="shopping-query"
            className="shopping-query-input"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            maxLength={300}
            placeholder="e.g. noise-cancelling headphones under ₹10,000"
            disabled={searching || sendingToChat}
          />
          <button
            className="feature-action"
            type="submit"
            disabled={!connected || !searchConfigured || query.trim().length < 2 || searching || sendingToChat}
          >
            <Icon name="search" size={15} />
            {searching ? "Searching…" : "Search products"}
          </button>
        </div>
      </form>

      {!connected && <p className="feature-error">Connect to the FRIDAY backend to search products.</p>}
      {connected && !searchConfigured && (
        <p className="feature-error">
          Configure GEMINI_API_KEY with Google Search access or OPENAI_API_KEY with a web-search model to enable live product search.
        </p>
      )}
      {error && <p className="feature-error" role="alert">{error}</p>}

      {searching && <div className="empty-state">Searching live product listings…</div>}
      {!searching && !searchResult && !error && (
        <div className="empty-state">
          <Icon name="shoppingCart" size={19} />
          Enter a product or shopping need to see recommendations.
        </div>
      )}
      {searchResult?.category === "educational" && (
        <article className="shopping-comparison-result educational-result" aria-live="polite">
          <div className="feature-eyebrow">EDUCATIONAL SEARCH</div>
          <p>{searchResult.answer}</p>
          {searchResult.best_image ? (
            <figure className="educational-image">
              <Image
                src={searchResult.best_image.url}
                alt={searchResult.best_image.alt_text}
                width={960}
                height={640}
                unoptimized
                referrerPolicy="no-referrer"
              />
              <figcaption>
                <span>Ranked by Gemini using source metadata.</span>
                <a
                  href={searchResult.best_image.source_url}
                  target="_blank"
                  rel="noreferrer"
                >
                  Image source
                </a>
              </figcaption>
            </figure>
          ) : (
            <p className="shopping-muted">No relevant image source was returned for this question.</p>
          )}
        </article>
      )}
      {searchResult?.category === "general" && (
        <article className="shopping-comparison-result" aria-live="polite">
          <div className="feature-eyebrow">GROUNDED WEB ANSWER</div>
          <p>{searchResult.answer}</p>
        </article>
      )}
      {searchResult?.category === "shopping" && bestMatchProduct && (
        <article className="shopping-comparison-result shopping-best-match" aria-live="polite">
          <div className="feature-eyebrow">FRIDAY&apos;S BEST PRODUCT MATCH</div>
          <h2>{bestMatchProduct.name}</h2>
          <p>{searchResult.best_match_reason ?? "Selected from the grounded product listings."}</p>
          {bestMatchProduct.image_url && (
            <a href={bestMatchProduct.image_url} target="_blank" rel="noreferrer">
              <Image
                className="shopping-featured-image"
                src={bestMatchProduct.image_url}
                alt={`${bestMatchProduct.name} selected product image`}
                width={320}
                height={240}
                unoptimized
                referrerPolicy="no-referrer"
              />
            </a>
          )}
          <ProductDetails
            specifications={bestMatchProduct.specifications}
            userRating={bestMatchProduct.user_rating}
            platformRating={bestMatchProduct.platform_rating}
            warranty={bestMatchProduct.warranty}
          />
        </article>
      )}
      {searchResult?.category === "shopping" && products.length > 0 && (
        <>
          <p className="shopping-data-note">
            {voiceAssistedMode
              ? "Voice-assisted mode is active: selecting a product immediately opens its retailer page."
              : "Selecting a product sends its details to FRIDAY chat; choose Send to open its retailer. Product details and prices are based on cited Google Search sources."}{" "}
            Prices and availability may change.
          </p>
          <div className="shopping-table-scroll">
            <table className="shopping-table">
              <thead>
                <tr>
                  <th scope="col">Select</th>
                  <th scope="col">Product name</th>
                  <th scope="col">Price</th>
                  <th scope="col">Multi-site pricing</th>
                </tr>
              </thead>
              <tbody>
                {products.map((product) => {
                  const isSelected = selectedId === product.id;
                  return (
                    <tr key={product.id} className={isSelected ? "shopping-row-selected" : ""}>
                      <td>
                        <input
                          type="radio"
                          name="shopping-product"
                          value={product.id}
                          checked={isSelected}
                          disabled={sendingToChat && !voiceAssistedMode}
                          onChange={() => void selectProduct(product)}
                          aria-label={
                            voiceAssistedMode
                              ? `Open ${product.name} at the retailer`
                              : `Send ${product.name} details to FRIDAY chat; Send opens its retailer`
                          }
                        />
                      </td>
                      <td>
                        <a href={product.link} target="_blank" rel="noreferrer">{product.name}</a>
                        {product.id === searchResult.best_match_id && (
                          <span className="shopping-product-source">AI match</span>
                        )}
                        <span className="shopping-product-source">{product.source}</span>
                        <ProductDetails
                          specifications={product.specifications}
                          userRating={product.user_rating}
                          platformRating={product.platform_rating}
                          warranty={product.warranty}
                        />
                        {product.image_url && (
                          <a href={product.image_url} target="_blank" rel="noreferrer">
                            <Image
                              className="shopping-product-image"
                              src={product.image_url}
                              alt={`${product.name} product image`}
                              width={128}
                              height={96}
                              unoptimized
                              referrerPolicy="no-referrer"
                            />
                            <span className="shopping-product-source">Cited image source</span>
                          </a>
                        )}
                      </td>
                      <td>{product.price}</td>
                      <td>
                        <OfferComparisonTable offers={product.offers} />
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </>
      )}
      {searchResult?.category === "shopping" && products.length === 0 && (
        <div className="empty-state">No cited product listings were found for this query.</div>
      )}

      {selectedProduct && !voiceAssistedMode && (
        <div className="shopping-manual-send" aria-live="polite">
          <div>
            <span className="shopping-product-source">Selected retailer URL</span>
            <a href={selectedProduct.link} target="_blank" rel="noreferrer">
              {selectedProduct.link}
            </a>
          </div>
          <button
            className="feature-action"
            type="button"
            aria-label="Send and open selected retailer"
            onClick={() => window.location.assign(selectedProduct.link)}
          >
            <Icon name="send" size={15} />
            Send
          </button>
        </div>
      )}

      {sendingToChat && (
        <div className="shopping-comparison-result" role="status">
          Sending {selectedProduct?.name} to FRIDAY chat…
        </div>
      )}
      {chatReply && (
        <article className="shopping-comparison-result" aria-live="polite">
          <div className="feature-eyebrow">FRIDAY CHAT</div>
          <p>{chatReply}</p>
        </article>
      )}
      <GroundedSources sources={sources} />
    </section>
  );
}

function ProductDetails({
  specifications,
  userRating,
  platformRating,
  warranty,
}: {
  specifications: string[];
  userRating: string;
  platformRating: string;
  warranty: string;
}) {
  if (specifications.length === 0 && !userRating && !platformRating && !warranty) return null;

  return (
    <div className="shopping-product-details">
      {specifications.length > 0 && (
        <span><strong>Specifications:</strong> {specifications.join(" · ")}</span>
      )}
      {userRating && <span><strong>User rating:</strong> {userRating}</span>}
      {platformRating && <span><strong>Platform rating:</strong> {platformRating}</span>}
      {warranty && <span><strong>Warranty:</strong> {warranty}</span>}
    </div>
  );
}

function OfferComparisonTable({ offers }: { offers: ShoppingOffer[] }) {
  if (offers.length === 0) return <span className="shopping-muted">No cited prices.</span>;

  return (
    <div className="shopping-price-table-scroll">
      <table className="shopping-price-table">
        <caption className="sr-only">Retailer price comparison</caption>
        <thead>
          <tr>
            <th scope="col">Retailer</th>
            <th scope="col">Price</th>
            <th scope="col">Shipping</th>
            <th scope="col">Total</th>
          </tr>
        </thead>
        <tbody>
          {offers.map((offer, index) => (
            <tr key={`${offer.site}-${offer.link}-${index}`}>
              <td>
                <a href={offer.link} target="_blank" rel="noreferrer">{offer.site}</a>
                {offer.title && <span className="shopping-product-source">{offer.title}</span>}
              </td>
              <td>{offer.price}</td>
              <td>{offer.shipping ?? "Not listed"}</td>
              <td>{offer.total ?? offer.price}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function GroundedSources({ sources }: { sources: ShoppingSource[] }) {
  const uniqueSources = sources.filter(
    (source, index) => sources.findIndex((item) => item.url === source.url) === index,
  );
  if (uniqueSources.length === 0) return null;

  return (
    <div className="shopping-source-list">
      <span>Grounded sources:</span>
      {uniqueSources.map((source) => (
        <span key={source.url}>
          <a href={source.url} target="_blank" rel="noreferrer">{source.title}</a>
          {source.image_url && (
            <> · <a href={source.image_url} target="_blank" rel="noreferrer">Image</a></>
          )}
        </span>
      ))}
    </div>
  );
}
