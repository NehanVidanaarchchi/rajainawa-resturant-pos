import useConfirm from "../../hooks/useConfirm";
import { AccessibleCheckbox } from "../../components/ui";
import { useState } from "react";

import {
  Plus,
  Search,
  Pencil,
  Archive,
  RotateCcw,
  X,
  ImagePlus,
  UtensilsCrossed,
  LoaderCircle,
  Power,
} from "lucide-react";

import toast from "react-hot-toast";

import { useAuth } from "../../context/useAuth";

import useNetwork from "../../hooks/useNetwork";

import useRestaurantCollection from "../../hooks/useRestaurantCollection";

import {
  MAX_PRODUCT_VARIANTS,
  getProductCosts,
  saveProduct,
  archiveProduct,
  restoreProduct,
  setProductAvailability,
  setProductServiceChargeEligibility,
} from "../../services/menuService";

import {
  compressImage,
} from "../../utils/imageUtils";

import ManagementDialog from "../../components/ManagementDialog";
import "../../styles/management.css";
import "../../styles/menu.css";

function getEmptyForm() {
  return {
    name: "",
    staffName: "",
    searchAliases: "",
    categoryId: "",
    description: "",
    imageUrl: "",
    available: true,
    serviceChargeEligible: false,
    variants: [
      {
        id: "normal",
        name: "Normal",
        price: "",
        enabled: true,
      },
      {
        id: "medium",
        name: "Medium",
        price: "",
        enabled: false,
      },
      {
        id: "large",
        name: "Large",
        price: "",
        enabled: false,
      },
    ],
  };
}

function formatPrice(value) {
  return Number(value).toLocaleString("en-LK", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
}

export default function Products() {
  const confirm = useConfirm();
  const { profile } = useAuth();

  const restaurantId = profile.restaurantId;

  const isOnline = useNetwork();

  const {
    data: products,
    loading,
    error,
    fromCache,
  } = useRestaurantCollection(
    restaurantId,
    "products"
  );

  const {
    data: categories,
    loading: categoriesLoading,
    error: categoriesError,
    fromCache: categoriesFromCache,
  } = useRestaurantCollection(
    restaurantId,
    "categories"
  );

  const [search, setSearch] = useState("");

  const [categoryFilter, setCategoryFilter] =
    useState("all");

  const [showArchived, setShowArchived] =
    useState(false);

  const [modalOpen, setModalOpen] =
    useState(false);

  const [editingId, setEditingId] =
    useState(null);

  const [saving, setSaving] =
    useState(false);

  const [processingImage, setProcessingImage] =
    useState(false);

  const [form, setForm] =
    useState(getEmptyForm);

  const activeCategories = categories.filter(
    (category) =>
      category.active && !category.archived
  );

  const activeCategoryIds = new Set(
    activeCategories.map((category) => category.id)
  );

  const categoryMap = Object.fromEntries(
    categories.map((category) => [
      category.id,
      category.name,
    ])
  );

  function isAvailable(product) {
    return (
      product.available &&
      !product.archived &&
      activeCategoryIds.has(product.categoryId)
    );
  }

  const filteredProducts = products.filter(
    (product) =>
      Boolean(product.archived) === showArchived &&
      product.name.toLowerCase().includes(
        search.toLowerCase()
      ) &&
      (
        categoryFilter === "all" ||
        product.categoryId === categoryFilter
      )
  );

  const currentProducts = products.filter(
    (product) => !product.archived
  );

  const canEdit =
    isOnline &&
    !fromCache &&
    !categoriesFromCache &&
    !error &&
    !categoriesError &&
    !loading &&
    !categoriesLoading &&
    !saving;

  function openCreate() {
    if (!activeCategories.length) {
      toast.error(
        "Create an active category first."
      );

      return;
    }

    setEditingId(null);
    setForm(getEmptyForm());
    setModalOpen(true);
  }

  async function openEdit(product) {
    if (saving) return;
    setSaving(true);
    let costs;
    try {
      costs = await getProductCosts(restaurantId, product.id);
    } catch (error) {
      toast.error("Could not load product costs. " + error.message);
      return;
    } finally {
      setSaving(false);
    }
    setEditingId(product.id);

    setForm({
      name: product.name,
      staffName: product.staffName ?? "",
      searchAliases: product.searchAliases ?? "",
      categoryId: product.categoryId,
      description: product.description || "",
      imageUrl: product.imageUrl || "",
      available: product.available,
      serviceChargeEligible: product.serviceChargeEligible === true,
      hasStoredCosts: costs.size > 0,
      variants: product.variants.map((variant) => {
        const id = variant.id ?? variant.name.toLowerCase();
        return { ...variant, id, costPrice: costs.get(id) ?? "" };
      }),
    });

    setModalOpen(true);
  }

  function updateVariant(index, key, value) {
    setForm((previous) => ({
      ...previous,

      variants: previous.variants.map(
        (variant, variantIndex) =>
          variantIndex === index
            ? {
                ...variant,
                [key]: value,
              }
            : variant
      ),
    }));
  }

  async function handleImage(event) {
    const file = event.target.files?.[0];

    if (!file) return;

    try {
      setProcessingImage(true);

      const imageUrl = await compressImage(file);

      setForm((previous) => ({
        ...previous,
        imageUrl,
      }));

      toast.success("Product image prepared.");
    } catch (err) {
      toast.error(err.message);
    } finally {
      setProcessingImage(false);
      event.target.value = "";
    }
  }

  async function handleSave(event) {
    event.preventDefault();

    if (!canEdit || processingImage) return;

    if (!form.name.trim()) {
      toast.error("Enter product name.");
      return;
    }

    if (
      !activeCategoryIds.has(form.categoryId)
    ) {
      toast.error("Select an active category.");
      return;
    }

    if (
      !form.variants.some(
        (variant) => variant.enabled
      )
    ) {
      toast.error("Enable at least one size.");
      return;
    }

    try {
      setSaving(true);

      await saveProduct(restaurantId, form, editingId);

      toast.success(
        editingId
          ? "Product updated."
          : "Product created."
      );

      setModalOpen(false);
    } catch (err) {
      toast.error(err.message);
    } finally {
      setSaving(false);
    }
  }

  async function handleServiceCharge(product, eligible) {
    if (!canEdit || saving) return;
    setSaving(true);
    try {
      await setProductServiceChargeEligibility(restaurantId, product.id, eligible);
      toast.success("Service charge eligibility updated for new order items.");
    } catch (error) {
      toast.error(error.message);
    } finally {
      setSaving(false);
    }
  }

  async function handleAvailability(product) {
    if (!canEdit) return;

    if (
      !product.available &&
      !activeCategoryIds.has(product.categoryId)
    ) {
      toast.error(
        "Activate the product category first."
      );
      return;
    }

    try {
      setSaving(true);

      await setProductAvailability(
        restaurantId,
        product.id,
        !product.available
      );

      toast.success("Availability updated.");
    } catch (err) {
      toast.error(err.message);
    } finally {
      setSaving(false);
    }
  }

  async function handleArchive(product) {
    if (!canEdit) return;

    if (
      !await confirm({ title: "Confirm action", message: `Archive "${product.name}"?` })
    ) return;

    try {
      setSaving(true);

      await archiveProduct(
        restaurantId,
        product.id
      );

      toast.success("Product archived.");
    } catch (err) {
      toast.error(err.message);
    } finally {
      setSaving(false);
    }
  }

  async function handleRestore(product) {
    if (!canEdit) return;

    try {
      setSaving(true);

      await restoreProduct(
        restaurantId,
        product.id
      );

      toast.success(
        "Product restored as unavailable."
      );
    } catch (err) {
      toast.error(err.message);
    } finally {
      setSaving(false);
    }
  }

  return (
    <section className="management-page">

      <div className="page-heading">

        <div>
          <span className="page-eyebrow">
            MENU MANAGEMENT
          </span>

          <h1>Products</h1>

          <p>
            Manage food items, images,
            prices and availability.
          </p>
        </div>

        <button
          className="management-primary"
          disabled={!canEdit}
          onClick={openCreate}
        >
          <Plus size={18} />
          Add product
        </button>

      </div>

      {(fromCache || categoriesFromCache) && (
        <div className="management-notice">
          Showing cached menu data.
          Cloud connection required for editing.
        </div>
      )}

      {(error || categoriesError) && (
        <div className="management-error">
          {error || categoriesError}
        </div>
      )}

      <div className="management-stats">

        <article className="dashboard-stat">
          <span>Total products</span>
          <h2>{currentProducts.length}</h2>
        </article>

        <article className="dashboard-stat">
          <span>Available</span>

          <h2>
            {currentProducts.filter(
              isAvailable
            ).length}
          </h2>
        </article>

        <article className="dashboard-stat">
          <span>Unavailable</span>

          <h2>
            {currentProducts.filter(
              (product) => !isAvailable(product)
            ).length}
          </h2>
        </article>

      </div>

      <article className="management-panel">

        <div className="management-toolbar">

          <div className="management-search">
            <Search size={18} />

            <input
              aria-label="Search products"
              placeholder="Search products..."
              value={search}
              onChange={(event) =>
                setSearch(event.target.value)
              }
            />
          </div>

          <select
            aria-label="Filter by category"
            className="management-select"
            value={categoryFilter}
            onChange={(event) =>
              setCategoryFilter(
                event.target.value
              )
            }
          >
            <option value="all">
              All categories
            </option>

            {categories.map((category) => (
              <option
                key={category.id}
                value={category.id}
              >
                {category.name}
              </option>
            ))}
          </select>

          <button
            className={`management-secondary ${
              showArchived
                ? "filter-active"
                : ""
            }`}
            onClick={() =>
              setShowArchived(!showArchived)
            }
          >
            <Archive size={17} />

            {showArchived
              ? "Show products"
              : "Archived"}
          </button>

        </div>

        <div className="menu-results-heading">
          <h2>{showArchived ? "Archived products" : "Food menu"}</h2>
          {!loading && !categoriesLoading && <p>{filteredProducts.length} products</p>}
        </div>

        {loading || categoriesLoading ? (

          <div className="module-empty">
            <LoaderCircle className="auth-spinner" />
            <p>Loading products...</p>
          </div>

        ) : filteredProducts.length === 0 ? (

          <div className="module-empty">
            <UtensilsCrossed size={42} />

            <h3>No products found</h3>

            <p>
              Add your first food item or
              change your filters.
            </p>
          </div>

        ) : (

          <div className="menu-grid">
            {filteredProducts.map((product) => {
              const available = isAvailable(product);
              const status = product.archived ? "Archived" : available ? "Available" : "Unavailable";

              return (
                <article className="menu-card" key={product.id}>
                  <div className="menu-card-image">
                    {product.imageUrl ? (
                      <img src={product.imageUrl} alt="" loading="lazy" />
                    ) : (
                      <UtensilsCrossed size={32} aria-hidden="true" />
                    )}
                  </div>
                  <div className="menu-card-content">
                    <div className="menu-card-heading">
                      <div>
                        <p>{categoryMap[product.categoryId] || "Unknown category"}</p>
                        <h3>{product.name}</h3>
                      </div>
                      <span className={`management-status ${available ? "available" : "unavailable"}`}>
                        {status}
                      </span>
                    </div>
                    {product.description && <p className="menu-description">{product.description}</p>}
                    <dl className="menu-prices">
                      {product.variants.filter(({ enabled }) => enabled).map(({ name, price }) => (
                        <div key={name}>
                          <dt>{name}</dt>
                          <dd>Rs. {formatPrice(price)}</dd>
                        </div>
                      ))}
                    </dl>
                    {!product.archived && (
                      <AccessibleCheckbox label={`Service charge eligible for ${product.name}`}
                        checked={product.serviceChargeEligible === true}
                        disabled={!canEdit || saving}
                        onChange={(eligible) => handleServiceCharge(product, eligible)} />
                    )}
                  </div>

                  <div className="menu-card-actions">
                    {product.archived ? (
                      <button className="management-secondary" type="button" disabled={!canEdit}
                        onClick={() => handleRestore(product)}>
                        <RotateCcw size={16} /> Restore
                      </button>
                    ) : (
                      <>
                        <button className="management-secondary" type="button"
                          disabled={!canEdit || (!product.available && !activeCategoryIds.has(product.categoryId))}
                          onClick={() => handleAvailability(product)}>
                          <Power size={16} /> {product.available ? "Disable" : "Enable"}
                        </button>
                        <div className="management-actions">
                          <button type="button" title="Edit product" aria-label={`Edit ${product.name}`}
                            disabled={!canEdit || saving} onClick={() => openEdit(product)}>
                            <Pencil size={17} />
                          </button>
                          <button className="danger-action" type="button" title="Archive product"
                            aria-label={`Archive ${product.name}`} disabled={!canEdit}
                            onClick={() => handleArchive(product)}>
                            <Archive size={17} />
                          </button>
                        </div>
                      </>
                    )}
                  </div>
                </article>
              );
            })}
          </div>

        )}

      </article>

      {modalOpen && (

          <ManagementDialog label="Product editor" className="product-modal" busy={saving || processingImage} onClose={() => setModalOpen(false)}>

            <div className="management-modal-header">

              <div>
                <h2>
                  {editingId
                    ? "Edit product"
                    : "Add new product"}
                </h2>

                <p>Manage menu product details.</p>
              </div>

              <button
                className="modal-close"
                aria-label="Close"
                disabled={saving || processingImage}
                onClick={() =>
                  setModalOpen(false)
                }
              >
                <X size={22} />
              </button>

            </div>

            <form onSubmit={handleSave}>

              <div className="management-modal-body">

                <div className="management-field">

                  <label>Food image</label>

                  <label className="product-image-upload">

                    {processingImage ? (
                      <LoaderCircle
                        className="auth-spinner"
                        size={30}
                      />
                    ) : form.imageUrl ? (
                      <img
                        src={form.imageUrl}
                        alt="Product preview"
                      />
                    ) : (
                      <>
                        <ImagePlus size={30} />

                        <strong>
                          Upload product image
                        </strong>

                        <small>
                          JPG, PNG or WebP
                        </small>
                      </>
                    )}

                    <input
                      type="file"
                      accept="image/jpeg,image/png,image/webp"
                      disabled={
                        processingImage || saving
                      }
                      onChange={handleImage}
                    />

                  </label>

                  {form.imageUrl && (
                    <button
                      type="button"
                      className="remove-image"
                      disabled={saving || processingImage}
                      onClick={() =>
                        setForm({
                          ...form,
                          imageUrl: "",
                        })
                      }
                    >
                      Remove image
                    </button>
                  )}

                </div>

                <div className="management-form-grid">

                  <div className="management-field">

                    <label htmlFor="product-english-name">Product name (English)</label>

                    <input
                      required
                      id="product-english-name"
                      aria-describedby="product-english-help"
                      maxLength={100}
                      placeholder="Enter product name"
                      value={form.name}
                      onChange={(event) =>
                        setForm({
                          ...form,
                          name: event.target.value,
                        })
                      }
                    />

                    <small id="product-english-help">Shown on customer receipts.</small>
                  </div>

                  <label className="management-field">
                    <span>Staff display name (optional)</span>
                    <input maxLength={100} value={form.staffName}
                      onChange={(event) => setForm({ ...form, staffName: event.target.value })} />
                  </label>

                  <label className="management-field">
                    <span>Search keywords (optional)</span>
                    <textarea maxLength={500} value={form.searchAliases}
                      placeholder="Separate Sinhala, Singlish or English keywords with commas"
                      onChange={(event) => setForm({ ...form, searchAliases: event.target.value })} />
                  </label>

                  <div className="management-field">

                    <label>Category</label>

                    <select
                      required
                      value={form.categoryId}
                      onChange={(event) =>
                        setForm({
                          ...form,
                          categoryId:
                            event.target.value,
                        })
                      }
                    >

                      <option value="">
                        Select category
                      </option>

                      {activeCategories.map(
                        (category) => (
                          <option
                            key={category.id}
                            value={category.id}
                          >
                            {category.name}
                          </option>
                        )
                      )}

                    </select>

                  </div>

                </div>

                <div className="management-field">

                  <label>Description</label>

                  <textarea
                    rows={3}
                    maxLength={500}
                    placeholder="Optional food description"
                    value={form.description}
                    onChange={(event) =>
                      setForm({
                        ...form,
                        description:
                          event.target.value,
                      })
                    }
                  />

                </div>

                <div className="management-field">

                  <div className="panel-heading">
                    <h3>Sizes and prices</h3>
                    <button type="button" className="management-secondary"
                      disabled={form.variants.length >= MAX_PRODUCT_VARIANTS}
                      onClick={() => {
                        const variant = { id: crypto.randomUUID(), name: "", price: "", enabled: true };
                        setForm((previous) => ({ ...previous, variants: [...previous.variants, variant] }));
                      }}>
                      <Plus size={16} aria-hidden="true" /> Add size
                    </button>
                  </div>

                  <div className="variant-list">

                    {form.variants.map(
                      (variant, index) => (

                        <div
                          className="variant-row"
                          key={variant.id ?? index}
                        >
                          <label className="management-field">
                            <span>Size name</span>
                            <input type="text" required maxLength={60} value={variant.name}
                              placeholder="500 ml, 1 L, or Family pack"
                              onChange={(event) => updateVariant(index, "name", event.target.value)} />
                          </label>
                          <label className="management-check">
                            <input type="checkbox" checked={variant.enabled}
                              onChange={(event) => updateVariant(index, "enabled", event.target.checked)} />
                            Available for ordering
                          </label>

                          <div className="variant-price">

                            <span>LKR</span>

                            <input
                              type="number"
                              min="0"
                              max="1000000"
                              step="0.01"
                              aria-label={`Selling price for ${variant.name || "size " + (index + 1)} (LKR)`}
                              placeholder="0.00"
                              required={
                                variant.enabled
                              }
                              disabled={
                                !variant.enabled
                              }
                              value={
                                variant.price
                              }
                              onChange={(event) =>
                                updateVariant(
                                  index,
                                  "price",
                                  event.target.value
                                )
                              }
                            />

                          </div>
                          {["morningPrice", "lunchPrice"].map((field) => (
                            <label className="management-field" key={field}>
                              <span>{field === "morningPrice" ? "Morning" : "Lunch"} price (LKR)</span>
                              <input type="number" min="0" max="1000000" step="0.01"
                                placeholder="Use standard price" value={variant[field] ?? ""}
                                onChange={(event) => updateVariant(index, field, event.target.value)} />
                            </label>
                          ))}
                          <label className="management-field">
                            <span>Cost price (LKR)</span>
                            <input type="number" min="0" max="1000000" step="0.01"
                              value={variant.costPrice ?? ""}
                              onChange={(event) => updateVariant(index, "costPrice", event.target.value)} />
                          </label>
                          {variant.costPrice != null && variant.costPrice !== "" && variant.price !== "" && (
                            <p>Gross profit per unit Rs. {formatPrice(Number(variant.price) - Number(variant.costPrice))}</p>
                          )}
                          <button type="button" className="management-secondary"
                            disabled={form.variants.length <= 1}
                            aria-label={`Remove ${variant.name || "size " + (index + 1)}`}
                            onClick={() => setForm((previous) => ({ ...previous,
                              variants: previous.variants.filter((_, position) => position !== index),
                            }))}>
                            Remove
                          </button>

                        </div>

                      )
                    )}

                  </div>

                </div>

                <label className="management-check">

                  <input
                    type="checkbox"
                    checked={form.available}
                    onChange={(event) =>
                      setForm({
                        ...form,
                        available:
                          event.target.checked,
                      })
                    }
                  />

                  Available for ordering

                </label>
                <AccessibleCheckbox label="Eligible for optional service charge"
                  checked={form.serviceChargeEligible}
                  onChange={(serviceChargeEligible) => setForm({ ...form, serviceChargeEligible })} />

              </div>

              <div className="management-modal-footer">

                <button
                  className="management-secondary"
                  type="button"
                  disabled={saving || processingImage}
                  onClick={() =>
                    setModalOpen(false)
                  }
                >
                  Cancel
                </button>

                <button
                  className="management-primary"
                  type="submit"
                  disabled={
                    !canEdit ||
                    processingImage
                  }
                >
                  {saving
                    ? "Saving..."
                    : "Save product"}
                </button>

              </div>

            </form>
          </ManagementDialog>

      )}

    </section>
  );
}
