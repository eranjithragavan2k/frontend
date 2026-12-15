"use client";

import { useEffect, useRef, useState } from "react";
import type { FormEvent } from "react";

import Icon from "@/components/ui/Icon";
import {
  compareShoppingProduct,
  searchShoppingProducts,
  type ShoppingCompareResponse,
  type ShoppingProduct,
  type ShoppingSource,
} from "@/lib/api";

interface Props {
  connected: boolean;
  geminiConfigured: boolean;
}

export default function SmartShoppingPanel({
  connected,
  geminiConfigured,
}: Props) {
  const [query, setQuery] = useState("");
  const [searchedQuery, setSearchedQuery] = useState("");
  const [products, setProducts] = useState<ShoppingProduct[]>([]);
  const [sources, setSources] = useState<ShoppingSource[]>([]);
  const [selectedId, setSelectedId] = useState("");
  const [comparison, setComparison] = useState<ShoppingCompareResponse | null>(null);
  const [searching, setSearching] = useState(false);
  const [comparing, setComparing] = useState(false);
  const [error, setError] = useState("");
  const searchController = useRef<AbortController | null>(null);
  const compareController = useRef<AbortController | null>(null);

  useEffect(() => () => {
    searchController.current?.abort();
    compareController.current?.abort();
  }, []);

  const submitSearch = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const searchTerm = query.trim();
    if (searchTerm.length < 2 || searching) return;

    searchController.current?.abort();
    compareController.current?.abort();
    const controller = new AbortController();
    searchController.current = controller;
    setSearching(true);
    setError("");
    setProducts([]);
    setSources([]);
    setSelectedId("");
    setComparison(null);
    setSearchedQuery(searchTerm);

    try {
      const result = await searchShoppingProducts(searchTerm, controller.signal);
      setProducts(result.products);
      setSources(result.sources);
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
    setComparison(null);
    setError("");
    compareController.current?.abort();

    if (!geminiConfigured) return;

    const controller = new AbortController();
    compareController.current = controller;
    setComparing(true);
    try {
      const result = await compareShoppingProduct(
        searchedQuery,
        product.name,
        controller.signal,
      );
      setComparison(result);
    } catch (compareError) {
      if (!controller.signal.aborted) {
        setError(compareError instanceof Error ? compareError.message : "Could not compare retailer prices.");
      }
    } finally {
      if (compareController.current === controller) {
        compareController.current = null;
        setComparing(false);
      }
    }
  };

  const selectedProduct = products.find((product) => product.id === selectedId);

  return (
    <section className="feature-page">
      <div className="feature-eyebrow">LIVE PRODUCT SEARCH</div>
      <h1>Smart Shopping</h1>
      <p className="feature-intro">
        Ask Gemini to search the web for product listings, cited sources, and available image sources.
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
            disabled={searching || comparing}
          />
          <button
            className="feature-action"
            type="submit"
            disabled={!connected || !geminiConfigured || query.trim().length < 2 || searching || comparing}
          >
            <Icon name="search" size={15} />
            {searching ? "Searching…" : "Search with Gemini"}
          </button>
        </div>
      </form>

      {!connected && <p className="feature-error">Connect to the FRIDAY backend to search products.</p>}
      {connected && !geminiConfigured && (
        <p className="feature-error">
          Configure GEMINI_API_KEY in backend/.env to enable grounded product search and comparisons.
        </p>
      )}
      {error && <p className="feature-error" role="alert">{error}</p>}

      {searching && <div className="empty-state">Searching live product listings…</div>}
      {!searching && products.length === 0 && !error && (
        <div className="empty-state">
          <Icon name="shoppingCart" size={19} />
          Enter a product or shopping need to see recommendations.
        </div>
      )}
      {products.length > 0 && (
        <>
          <p className="shopping-data-note">
            Listings and prices are based on current Google Search sources and may change. Select a row to ask Gemini to compare retailer offers.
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
                          disabled={!geminiConfigured || comparing}
                          onChange={() => void selectProduct(product)}
                          aria-label={`Compare ${product.name}`}
                        />
                      </td>
                      <td>
                        <a href={product.link} target="_blank" rel="noreferrer">{product.name}</a>
                        <span className="shopping-product-source">{product.source}</span>
                        {product.image_url && (
                          <a
                            className="shopping-product-source"
                            href={product.image_url}
                            target="_blank"
                            rel="noreferrer"
                          >
                            Image source
                          </a>
                        )}
                      </td>
                      <td>{product.price}</td>
                      <td>
                        {isSelected && comparing ? (
                          <span className="shopping-muted">Loading retailer offers…</span>
                        ) : isSelected && comparison ? (
                          <div className="shopping-offer-list">
                            {comparison.offers.length === 0
                              ? "No retailer offers were returned."
                              : comparison.offers.map((offer, index) => (
                                <span key={`${offer.site}-${index}`}>
                                  {offer.link ? (
                                    <a href={offer.link} target="_blank" rel="noreferrer">{offer.site}</a>
                                  ) : offer.site}
                                  {": "}{offer.total ?? offer.price}
                                </span>
                              ))}
                          </div>
                        ) : geminiConfigured ? (
                          "Select to compare"
                        ) : (
                          <span className="shopping-muted">Offer comparison unavailable</span>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </>
      )}

      {selectedProduct && comparing && (
        <div className="shopping-comparison-result" role="status">
          Gemini is reviewing current offers for {selectedProduct.name}…
        </div>
      )}
      {comparison && !comparing && (
        <article className="shopping-comparison-result" aria-live="polite">
          <div className="feature-eyebrow">GEMINI COMPARISON</div>
          <h2>{comparison.product_name}</h2>
          <p>{comparison.recommendation}</p>
          <GroundedSources sources={comparison.sources} />
        </article>
      )}
      {!comparison && <GroundedSources sources={sources} />}
    </section>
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
