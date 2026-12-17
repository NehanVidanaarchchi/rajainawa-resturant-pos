import useConfirm from "../../hooks/useConfirm";
import { useState } from "react";

import {
  Plus,
  Search,
  Shapes,
  Pencil,
  Archive,
  RotateCcw,
  X,
  LoaderCircle,
  Power,
} from "lucide-react";

import toast from "react-hot-toast";

import { useAuth } from "../../context/useAuth";

import useNetwork from "../../hooks/useNetwork";

import useRestaurantCollection from "../../hooks/useRestaurantCollection";

import {
  saveCategory,
  setCategoryStatus,
  archiveCategory,
  restoreCategory,
} from "../../services/menuService";

import ManagementDialog from "../../components/ManagementDialog";
import "../../styles/management.css";

const emptyForm = {
  name: "",
  description: "",
  active: true,
};

export default function Categories() {
  const confirm = useConfirm();
  const { profile } = useAuth();

  const restaurantId = profile.restaurantId;

  const isOnline = useNetwork();

  const {
    data: categories,
    loading,
    error,
    fromCache,
  } = useRestaurantCollection(
    restaurantId,
    "categories"
  );

  const [search, setSearch] = useState("");

  const [showArchived, setShowArchived] =
    useState(false);

  const [modalOpen, setModalOpen] =
    useState(false);

  const [editingId, setEditingId] =
    useState(null);

  const [saving, setSaving] = useState(false);

  const [form, setForm] = useState(emptyForm);

  const filteredCategories = categories.filter(
    (category) =>
      Boolean(category.archived) === showArchived &&
      category.name.toLowerCase().includes(
        search.toLowerCase()
      )
  );

  function openCreate() {
    setEditingId(null);
    setForm({ ...emptyForm });
    setModalOpen(true);
  }

  function openEdit(category) {
    setEditingId(category.id);

    setForm({
      name: category.name,
      description: category.description || "",
      active: category.active,
    });

    setModalOpen(true);
  }

  async function handleSave(event) {
    event.preventDefault();

    if (saving || !isOnline || fromCache) return;

    if (!form.name.trim()) {
      toast.error("Enter category name.");
      return;
    }

    const duplicate = categories.some(
      (category) =>
        category.id !== editingId &&
        !category.archived &&
        category.name.trim().toLowerCase() ===
          form.name.trim().toLowerCase()
    );

    if (duplicate) {
      toast.error("Category already exists.");
      return;
    }

    try {
      setSaving(true);

      await saveCategory(restaurantId, form, editingId);

      toast.success(
        editingId
          ? "Category updated."
          : "Category created."
      );

      setModalOpen(false);
    } catch (err) {
      toast.error(err.message);
    } finally {
      setSaving(false);
    }
  }

  async function handleStatus(category) {
    if (!canEdit) return;
    const active = !category.active;
    setSaving(true);
    try {
      await setCategoryStatus(restaurantId, category.id, active);
      toast.success(active ? "Category activated." : "Category deactivated.");
    } catch (err) {
      toast.error(err.message);
    } finally {
      setSaving(false);
    }
  }

  async function handleArchive(category) {
    if (!isOnline || fromCache || saving) return;

    const confirmed = await confirm({ title: "Confirm action", message: `Archive "${category.name}"? Its products will remain stored.` });

    if (!confirmed) return;

    try {
      setSaving(true);

      await archiveCategory(
        restaurantId,
        category.id
      );

      toast.success("Category archived.");
    } catch (err) {
      toast.error(err.message);
    } finally {
      setSaving(false);
    }
  }

  async function handleRestore(category) {
    if (!isOnline || fromCache || saving) return;

    try {
      setSaving(true);

      await restoreCategory(
        restaurantId,
        category.id
      );

      toast.success("Category restored.");
    } catch (err) {
      toast.error(err.message);
    } finally {
      setSaving(false);
    }
  }

  const canEdit =
    isOnline && !fromCache && !saving && !error;

  return (
    <section className="management-page">

      <div className="page-heading">
        <div>
          <span className="page-eyebrow">
            MENU MANAGEMENT
          </span>

          <h1>Categories</h1>

          <p>
            Organize your restaurant food menu.
          </p>
        </div>

        <button
          className="management-primary"
          onClick={openCreate}
          disabled={!canEdit || loading}
        >
          <Plus size={18} />
          Add category
        </button>
      </div>

      {fromCache && (
        <div className="management-notice">
          Showing locally cached data.
          Connect to Firebase to make changes.
        </div>
      )}

      {error && (
        <div className="management-error">
          {error}
        </div>
      )}

      <div className="management-stats">
        <article className="dashboard-stat">
          <span>Total categories</span>
          <h2>
            {categories.filter(
              (item) => !item.archived
            ).length}
          </h2>
        </article>

        <article className="dashboard-stat">
          <span>Active</span>
          <h2>
            {categories.filter(
              (item) =>
                item.active && !item.archived
            ).length}
          </h2>
        </article>

        <article className="dashboard-stat">
          <span>Archived</span>
          <h2>
            {categories.filter(
              (item) => item.archived
            ).length}
          </h2>
        </article>
      </div>

      <article className="management-panel">

        <div className="management-toolbar">

          <div className="management-search">
            <Search size={18} />

            <input
              placeholder="Search categories..."
              value={search}
              onChange={(event) =>
                setSearch(event.target.value)
              }
            />
          </div>

          <button
            className={`management-secondary ${
              showArchived ? "filter-active" : ""
            }`}
            onClick={() =>
              setShowArchived(!showArchived)
            }
          >
            <Archive size={17} />

            {showArchived
              ? "Show active list"
              : "Show archived"}
          </button>

        </div>

        {loading ? (

          <div className="module-empty">
            <LoaderCircle className="auth-spinner" />
            <p>Loading categories...</p>
          </div>

        ) : filteredCategories.length === 0 ? (

          <div className="module-empty">
            <Shapes size={42} />

            <h3>No categories found</h3>

            <p>
              Create a category or change
              your search filters.
            </p>
          </div>

        ) : (

          <div className="management-table-scroll">
            <table className="management-table">
              <thead>
                <tr>
                  <th>Category</th>
                  <th>Description</th>
                  <th>Status</th>
                  <th>Actions</th>
                </tr>
              </thead>

              <tbody>
                {filteredCategories.map((category) => (
                  <tr key={category.id}>

                    <td>
                      <div className="management-item">
                        <div className="category-icon">
                          <Shapes size={22} />
                        </div>

                        <strong>
                          {category.name}
                        </strong>
                      </div>
                    </td>

                    <td>
                      {category.description || "—"}
                    </td>

                    <td>
                      <span
                        className={`management-status admin-status ${
                          category.active &&
                          !category.archived
                            ? "available"
                            : "unavailable"
                        }`}
                      >
                        {category.archived
                          ? "Archived"
                          : category.active
                          ? "Active"
                          : "Inactive"}
                      </span>
                    </td>

                    <td>
                      <div className="management-actions admin-actions">

                        {category.archived ? (
                          <button
                            type="button"
                            className="admin-action-btn"
                            title="Restore category"
                            aria-label="Restore category"
                            disabled={!canEdit}
                            onClick={() =>
                              handleRestore(category)
                            }
                          >
                            <RotateCcw size={17} />
                          </button>
                        ) : (
                          <>
                            <button
                              type="button"
                              className="admin-action-btn"
                              title={category.active ? "Deactivate category" : "Activate category"}
                              aria-label={category.active ? "Deactivate category" : "Activate category"}
                              disabled={!canEdit}
                              onClick={() => handleStatus(category)}
                            >
                              <Power size={17} />
                            </button>
                            <button
                              type="button"
                              className="admin-action-btn"
                              title="Edit category"
                              aria-label="Edit category"
                              disabled={!canEdit}
                              onClick={() =>
                                openEdit(category)
                              }
                            >
                              <Pencil size={17} />
                            </button>

                            <button
                              title="Archive category"
                              aria-label="Archive category"
                              type="button" className="admin-action-btn danger-action"
                              disabled={!canEdit}
                              onClick={() =>
                                handleArchive(category)
                              }
                            >
                              <Archive size={17} />
                            </button>
                          </>
                        )}

                      </div>
                    </td>

                  </tr>
                ))}
              </tbody>
            </table>
          </div>

        )}

      </article>

      {modalOpen && (
          <ManagementDialog label="Category editor" busy={saving} onClose={() => setModalOpen(false)}>

            <div className="management-modal-header">
              <div>
                <h2>
                  {editingId
                    ? "Edit category"
                    : "Add category"}
                </h2>

                <p>Manage food category details.</p>
              </div>

              <button
                className="modal-close"
                disabled={saving}
                onClick={() => setModalOpen(false)}
                aria-label="Close"
              >
                <X size={22} />
              </button>
            </div>

            <form onSubmit={handleSave}>

              <div className="management-modal-body">

                <div className="management-field">
                  <label>Category name</label>

                  <input
                    required
                    maxLength={100}
                    placeholder="Enter category name"
                    value={form.name}
                    onChange={(event) =>
                      setForm({
                        ...form,
                        name: event.target.value,
                      })
                    }
                  />
                </div>

                <div className="management-field">
                  <label>Description</label>

                  <textarea
                    rows={4}
                    maxLength={500}
                    placeholder="Optional description"
                    value={form.description}
                    onChange={(event) =>
                      setForm({
                        ...form,
                        description: event.target.value,
                      })
                    }
                  />
                </div>

                <label className="management-check">
                  <input
                    type="checkbox"
                    checked={form.active}
                    onChange={(event) =>
                      setForm({
                        ...form,
                        active: event.target.checked,
                      })
                    }
                  />

                  Active category
                </label>

              </div>

              <div className="management-modal-footer">

                <button
                  type="button"
                  className="management-secondary"
                  disabled={saving}
                  onClick={() => setModalOpen(false)}
                >
                  Cancel
                </button>

                <button
                  type="submit"
                  className="management-primary"
                  disabled={!canEdit}
                >
                  {saving
                    ? "Saving..."
                    : "Save category"}
                </button>

              </div>

            </form>
          </ManagementDialog>
      )}

    </section>
  );
}
