import useConfirm from "../../hooks/useConfirm";
import {
  useEffect,
  useState,
  useCallback,
  useRef,
} from "react";

import {
  Users,
  UserRoundPlus,
  ShieldCheck,
  Shield,
  Monitor,
  ChefHat,
  Search,
  Pencil,
  Power,
  RefreshCw,
  Eye,
  EyeOff,
  X,
} from "lucide-react";

import toast from "react-hot-toast";

import {
  useAuth,
} from "../../context/useAuth";

import useNetwork from "../../hooks/useNetwork";

import {
  getStaff,
  createStaff,
  updateStaff,
  setStaffStatus,
} from "../../services/staffService";

import ManagementDialog from "../../components/ManagementDialog";
import "../../styles/management.css";
import "../../styles/staff.css";

const initialForm = {
  name: "",
  username: "",
  phone: "",
  role: "cashier",
  pin: "",
  confirmPin: "",
};

const roleDetails = {
  admin: {
    label: "Administrator",
    icon: Shield,
  },

  cashier: {
    label: "Cashier",
    icon: Monitor,
  },

  kitchen: {
    label: "Kitchen staff",
    icon: ChefHat,
  },
};

function getRoleLabel(employee) {
  return employee.isSuperAdmin
    ? "Super Admin"
    : roleDetails[employee.role]?.label ||
        employee.role;
}

function getRoleIcon(employee) {
  return employee.isSuperAdmin
    ? ShieldCheck
    : roleDetails[employee.role]?.icon ||
        Users;
}

export default function Staff() {
  const { profile, user } = useAuth();
  const currentUid = user?.uid;
  const accountScope = JSON.stringify([currentUid, profile?.restaurantId, profile?.role, profile?.isSuperAdmin]);
  return <StaffWorkspace key={accountScope} profile={profile} currentUid={currentUid} />;
}

function StaffWorkspace({ profile, currentUid }) {
  const confirm = useConfirm();
  const isOnline = useNetwork();

  const isAdmin =
    profile?.role === "admin";

  const isSuperAdmin =
    profile?.isSuperAdmin === true;

  const allowedRoles = !isAdmin
    ? []
    : isSuperAdmin
      ? ["admin", "cashier", "kitchen"]
      : ["cashier", "kitchen"];

  const [staff, setStaff] =
    useState([]);

  const [loading, setLoading] =
    useState(true);

  const [saving, setSaving] =
    useState(false);

  const [error, setError] =
    useState("");

  const [search, setSearch] =
    useState("");

  const [roleFilter, setRoleFilter] =
    useState("all");

  const [statusFilter, setStatusFilter] =
    useState("all");

  const [modal, setModal] =
    useState(null);

  const [selected, setSelected] =
    useState(null);

  const [form, setForm] =
    useState({ ...initialForm });

  const [showPin, setShowPin] =
    useState(false);

  const busyRef = useRef(false);

  /* ======================================
     LOAD STAFF
  ====================================== */

  const loadStaff = useCallback(
    async () => {
      if (!isAdmin) return;

      try {
        setLoading(true);
        setError("");

        const records =
          await getStaff();

        setStaff(records);

      } catch (error) {
        console.error(
          "STAFF LOAD ERROR:",
          error.code,
          error.message
        );

        setError(
          error.message ||
          "Unable to load staff accounts."
        );

      } finally {
        setLoading(false);
      }
    },
    [isAdmin]
  );

  useEffect(() => {
    if (!isOnline || !isAdmin) return;
    let active = true;
    queueMicrotask(() => { if (active) loadStaff(); });
    return () => { active = false; };
  }, [loadStaff, isOnline, isAdmin]);

  /* ======================================
     PERMISSIONS
  ====================================== */

  function canManage(employee) {
    if (
      !isAdmin ||
      employee.isSuperAdmin ||
      employee.uid === currentUid
    ) {
      return false;
    }

    return allowedRoles.includes(
      employee.role
    );
  }

  function changeField(key, value) {
    setForm((previous) => ({
      ...previous,
      [key]: value,
    }));
  }

  /* ======================================
     OPEN MODALS
  ====================================== */

  function openCreate() {
    setSelected(null);

    setForm({
      ...initialForm,
    });

    setShowPin(false);

    setModal("create");
  }

  function openEdit(employee) {
    if (!canManage(employee)) return;

    setSelected(employee);

    setForm({
      ...initialForm,

      name: employee.name,

      username: employee.username,

      phone: employee.phone || "",

      role: employee.role,
    });

    setModal("edit");
  }

  function closeModal() {
    if (saving) return;

    setModal(null);
    setSelected(null);

    setForm({
      ...initialForm,
    });

    setShowPin(false);
  }

  /* ======================================
     CREATE / UPDATE STAFF
  ====================================== */

  async function handleSubmit(event) {
    event.preventDefault();

    if (!isOnline) {
      toast.error(
        "Internet connection required."
      );

      return;
    }

    if (busyRef.current) return;

    busyRef.current = true;
    setSaving(true);

    try {
      if (modal === "create") {
        if (
          !allowedRoles.includes(
            form.role
          )
        ) {
          throw new Error(
            "You cannot create this role."
          );
        }

        if (
          !/^\d{6,12}$/.test(
            form.pin
          )
        ) {
          throw new Error(
            "PIN must contain 6-12 digits."
          );
        }

        if (
          form.pin !==
          form.confirmPin
        ) {
          throw new Error(
            "PIN numbers do not match."
          );
        }

        await createStaff({
          name: form.name,

          username: form.username,

          phone: form.phone,

          role: form.role,

          pin: form.pin,
        });

        toast.success(
          `${roleDetails[form.role].label} account created.`
        );

      } else if (modal === "edit") {
        await updateStaff({
          uid: selected.uid,

          name: form.name,

          phone: form.phone,
        });

        toast.success(
          "Staff information updated."
        );
      }

      setModal(null);
      setSelected(null);

      setForm({
        ...initialForm,
      });

      setShowPin(false);

      await loadStaff();

    } catch (error) {
      console.error(
        "STAFF SAVE ERROR:",
        error.code,
        error.message
      );

      toast.error(
        error.message ||
        "Unable to save staff."
      );

    } finally {
      busyRef.current = false;

      setSaving(false);
    }
  }

  /* ======================================
     ENABLE / DISABLE
  ====================================== */

  async function handleToggle(employee) {
    if (
      !canManage(employee) ||
      !isOnline ||
      busyRef.current
    ) return;

    const nextStatus =
      !employee.active;

    const confirmed = await confirm({ title: "Confirm action", message: `${nextStatus ? "Enable" : "Disable"} ` +
      `${employee.name}'s POS access?` });

    if (!confirmed) return;

    busyRef.current = true;
    setSaving(true);

    try {
      await setStaffStatus(
        employee.uid,
        nextStatus
      );

      toast.success(
        nextStatus
          ? "Staff access enabled."
          : "Staff access disabled."
      );

      await loadStaff();

    } catch (error) {
      toast.error(error.message);

      await loadStaff();

    } finally {
      busyRef.current = false;

      setSaving(false);
    }
  }

  /* ======================================
     SEARCH AND FILTER
  ====================================== */

  const filteredStaff = staff.filter(
    (employee) => {
      const term =
        search.toLowerCase();

      const matchesSearch = [
        employee.name,
        employee.username,
        employee.phone,
      ].some((value) =>
        String(value || "")
          .toLowerCase()
          .includes(term)
      );

      const matchesRole =
        roleFilter === "all" ||
        employee.role === roleFilter;

      const matchesStatus =
        statusFilter === "all" ||
        (
          statusFilter === "active" &&
          employee.active
        ) ||
        (
          statusFilter === "disabled" &&
          !employee.active
        );

      return (
        matchesSearch &&
        matchesRole &&
        matchesStatus
      );
    }
  );

  const stats = [
    {
      title: "Total staff",

      count: staff.length,

      icon: Users,
    },

    {
      title: "Administrators",

      count: staff.filter(
        (item) => item.role === "admin"
      ).length,

      icon: ShieldCheck,
    },

    {
      title: "Cashiers",

      count: staff.filter(
        (item) => item.role === "cashier"
      ).length,

      icon: Monitor,
    },

    {
      title: "Kitchen staff",

      count: staff.filter(
        (item) => item.role === "kitchen"
      ).length,

      icon: ChefHat,
    },
  ];

  if (!isAdmin) {
    return (
      <div className="management-error">
        Administrator permission required.
      </div>
    );
  }

  return (
    <section className="management-page staff-page">

      {/* HEADER */}

      <div className="page-heading">

        <div>

          <span className="page-eyebrow">
            TEAM MANAGEMENT
          </span>

          <h1>Staff management</h1>

          <p>
            Manage employee accounts,
            roles and permissions.
          </p>

        </div>

        <button
          className="management-primary"
          disabled={!isOnline || saving}
          onClick={openCreate}
        >
          <UserRoundPlus size={19} />
          Add staff
        </button>

      </div>

      {/* PERMISSION INFORMATION */}

      <div className="staff-access-panel">

        <ShieldCheck size={25} />

        <div>

          <strong>
            {isSuperAdmin
              ? "Super Admin access"
              : "Administrator access"}
          </strong>

          <p>
            {isSuperAdmin
              ? "You can create Admin, Cashier and Kitchen accounts."
              : "You can create Cashier and Kitchen accounts. Sign in as Super Admin to add an Administrator."}
          </p>

        </div>

      </div>

      {!isOnline && (
        <div className="management-notice">
          Connect to the internet to manage staff.
        </div>
      )}

      {error && (
        <div className="management-error">
          {error}
        </div>
      )}

      {/* STATISTICS */}

      <div className="dashboard-stats">

        {stats.map((stat) => {
          const Icon = stat.icon;

          return (
            <article
              key={stat.title}
              className="dashboard-stat"
            >

              <div className="staff-stat-header">
                <span>{stat.title}</span>
                <Icon size={23} />
              </div>

              <h2>
                {loading || error || !isOnline
                  ? "—"
                  : stat.count}
              </h2>

            </article>
          );
        })}

      </div>

      {/* TOOLBAR */}

      <div className="staff-toolbar">

        <div className="management-search">

          <Search size={18} />

          <input
            aria-label="Search staff"
            placeholder="Search staff..."
            value={search}
            onChange={(e) =>
              setSearch(e.target.value)
            }
          />

        </div>

        <select
            aria-label="Filter by role"
          value={roleFilter}
          onChange={(e) =>
            setRoleFilter(e.target.value)
          }
        >
          <option value="all">
            All roles
          </option>

          <option value="admin">
            Administrators
          </option>

          <option value="cashier">
            Cashiers
          </option>

          <option value="kitchen">
            Kitchen staff
          </option>
        </select>

        <select
          value={statusFilter}
          onChange={(e) =>
            setStatusFilter(e.target.value)
          }
        >
          <option value="all">
            All statuses
          </option>

          <option value="active">
            Active
          </option>

          <option value="disabled">
            Disabled
          </option>
        </select>

        <button
          className="management-secondary"
          onClick={loadStaff}
          disabled={
            loading ||
            saving ||
            !isOnline
          }
          aria-label="Refresh staff"
        >
          <RefreshCw size={20} />
        </button>

      </div>

      {/* STAFF ACCOUNTS */}

      <article className="dashboard-panel">

        <div className="panel-heading">

          <div>
            <h2>Staff accounts</h2>

            <p>
              {filteredStaff.length} staff members loaded
            </p>
          </div>

          <Users size={23} />

        </div>

        {loading && isOnline ? (
          <div className="module-empty">
            Loading staff accounts...
          </div>
        ) : error ? (
          <div className="module-empty">
            Refresh to try loading staff again.
          </div>
        ) : (
          <div className="staff-grid">

            {filteredStaff.map((employee) => {
              const RoleIcon =
                getRoleIcon(employee);

              return (
                <article
                  className="staff-card"
                  key={employee.uid}
                >

                  <div className="staff-card-top">

                    <div className="staff-avatar">
                      <RoleIcon size={27} />
                    </div>

                    <span
                      className={`staff-status ${
                        employee.active
                          ? "active"
                          : "disabled"
                      }`}
                    >
                      {employee.active
                        ? "Active"
                        : "Disabled"}
                    </span>

                  </div>

                  <h3>{employee.name}</h3>

                  <p className="staff-username">
                    @{employee.username}
                  </p>

                  <div className="staff-role">
                    <RoleIcon size={16} />
                    {getRoleLabel(employee)}
                  </div>

                  <div className="staff-contact">
                    <span>Contact number</span>

                    <strong>
                      {employee.phone ||
                        "Not provided"}
                    </strong>
                  </div>

                  {canManage(employee) ? (
                    <div className="staff-actions">

                      <button
                        className="management-secondary"
                        disabled={
                          saving || !isOnline
                        }
                        onClick={() =>
                          openEdit(employee)
                        }
                      >
                        <Pencil size={16} />
                        Edit
                      </button>

                      <button
                        className={`staff-toggle ${
                          employee.active
                            ? "disable"
                            : "enable"
                        }`}
                        disabled={
                          saving || !isOnline
                        }
                        onClick={() =>
                          handleToggle(employee)
                        }
                      >
                        <Power size={16} />

                        {employee.active
                          ? "Disable"
                          : "Enable"}

                      </button>

                    </div>
                  ) : (
                    <div className="staff-protected">
                      <ShieldCheck size={17} />

                      {employee.uid === currentUid
                        ? "Your account"
                        : "Protected account"}
                    </div>
                  )}

                </article>
              );
            })}

            {!filteredStaff.length && (
              <div className="module-empty">

                <Users size={40} />

                <h3>No staff found</h3>

                <p>
                  Add staff or change the filters.
                </p>

              </div>
            )}

          </div>
        )}

      </article>

      {/* ADD / EDIT MODAL */}

      {modal && (
        <ManagementDialog label="Staff account" className="staff-modal" busy={saving} onClose={closeModal}>

            <div className="management-modal-header">

              <div>

                <h2>
                  {modal === "create"
                    ? "Add new staff"
                    : "Edit staff member"}
                </h2>

                <p>
                  {modal === "create"
                    ? "Create an employee login account."
                    : "Update employee information."}
                </p>

              </div>

              <button
                type="button"
                className="staff-icon-button"
                disabled={saving}
                onClick={closeModal}
                aria-label="Close"
              >
                <X size={22} />
              </button>

            </div>

            <form
              className="management-form"
              onSubmit={handleSubmit}
            >

              <label className="management-field">

                <span>Full name</span>

                <input
                  required
                  maxLength={100}
                  disabled={saving}
                  value={form.name}
                  placeholder="Enter employee name"
                  onChange={(e) =>
                    changeField(
                      "name",
                      e.target.value
                    )
                  }
                />

              </label>

              <label className="management-field">

                <span>Username</span>

                <input
                  required
                  minLength={3}
                  maxLength={30}
                  disabled={
                    saving ||
                    modal === "edit"
                  }
                  autoComplete="off"
                  value={form.username}
                  placeholder="Enter username"
                  onChange={(e) =>
                    changeField(
                      "username",
                      e.target.value
                        .toLowerCase()
                        .replace(
                          /[^a-z0-9._-]/g,
                          ""
                        )
                    )
                  }
                />

              </label>

              <label className="management-field">

                <span>Contact number</span>

                <input
                  type="tel"
                  maxLength={30}
                  disabled={saving}
                  placeholder="Optional"
                  value={form.phone}
                  onChange={(e) =>
                    changeField(
                      "phone",
                      e.target.value
                    )
                  }
                />

              </label>

              {/* ROLE SELECTION */}

              <div className="management-field">

                <span>Staff role</span>

                <div className="staff-role-options">

                  {allowedRoles.map((role) => {
                    const RoleIcon =
                      roleDetails[role].icon;

                    return (
                      <button
                        type="button"
                        key={role}
                        aria-pressed={form.role === role}
                        disabled={
                          saving ||
                          modal === "edit"
                        }
                        className={`staff-role-option ${
                          form.role === role
                            ? "selected"
                            : ""
                        }`}
                        onClick={() =>
                          changeField(
                            "role",
                            role
                          )
                        }
                      >

                        <RoleIcon size={25} />

                        <strong>
                          {roleDetails[role].label}
                        </strong>

                      </button>
                    );
                  })}

                </div>

              </div>

              {/* ACCOUNT PIN */}

              {modal === "create" && (
                <>

                  <label className="management-field">

                    <span>Login PIN</span>

                    <div className="staff-pin-input">

                      <input
                        required
                        type={
                          showPin
                            ? "text"
                            : "password"
                        }
                        inputMode="numeric"
                        autoComplete="new-password"
                        minLength={6}
                        maxLength={12}
                        disabled={saving}
                        placeholder="6-12 digit PIN"
                        value={form.pin}
                        onChange={(e) =>
                          changeField(
                            "pin",
                            e.target.value
                              .replace(/\D/g, "")
                              .slice(0, 12)
                          )
                        }
                      />

                      <button
                        type="button"
                        className="staff-icon-button"
                        aria-label={
                          showPin
                            ? "Hide PIN"
                            : "Show PIN"
                        }
                        onClick={() =>
                          setShowPin(!showPin)
                        }
                      >
                        {showPin
                          ? <EyeOff size={19} />
                          : <Eye size={19} />}
                      </button>

                    </div>

                  </label>

                  <label className="management-field">

                    <span>Confirm PIN</span>

                    <input
                      required
                      type={
                        showPin
                          ? "text"
                          : "password"
                      }
                      inputMode="numeric"
                      autoComplete="new-password"
                      minLength={6}
                      maxLength={12}
                      disabled={saving}
                      placeholder="Re-enter PIN"
                      value={form.confirmPin}
                      onChange={(e) =>
                        changeField(
                          "confirmPin",
                          e.target.value
                            .replace(/\D/g, "")
                            .slice(0, 12)
                        )
                      }
                    />

                  </label>

                </>
              )}

              <div className="management-modal-footer">

                <button
                  type="button"
                  className="management-secondary"
                  disabled={saving}
                  onClick={closeModal}
                >
                  Cancel
                </button>

                <button
                  type="submit"
                  className="management-primary"
                  disabled={
                    saving || !isOnline
                  }
                >

                  {saving
                    ? "Processing..."
                    : modal === "create"
                    ? "Create account"
                    : "Save changes"}

                </button>

              </div>

            </form>

        </ManagementDialog>
      )}

    </section>
  );
}
