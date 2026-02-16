import { useEffect, useState } from 'react';

interface User {
  id: number;
  username: string;
  email: string;
  role: 'admin' | 'user';
  status: 'pending' | 'approved' | 'banned';
  emailVerified: boolean;
  createdAt: string;
  approvedAt: string | null;
  lastLoginAt: string | null;
  // Trusted user fields
  isTrusted: boolean;
  maxUploadDurationSeconds: number;
  autoAcceptUploads: boolean;
  trustedAt: string | null;
}

interface TrustSettingsModal {
  userId: number;
  username: string;
  maxUploadDurationSeconds: number;
  autoAcceptUploads: boolean;
}

interface AddUserForm {
  username: string;
  email: string;
  password: string;
  role: 'admin' | 'user';
  autoApprove: boolean;
}

export default function Users() {
  const [users, setUsers] = useState<User[]>([]);
  const [loading, setLoading] = useState(true);
  const [filter, setFilter] = useState<'all' | 'pending' | 'approved' | 'banned' | 'trusted'>('all');
  const [actionLoading, setActionLoading] = useState<number | null>(null);
  const [autoApprove, setAutoApprove] = useState(false);
  const [autoApproveLoading, setAutoApproveLoading] = useState(false);
  const [trustModal, setTrustModal] = useState<TrustSettingsModal | null>(null);
  const [trustSettingsLoading, setTrustSettingsLoading] = useState(false);
  const [showAddUserModal, setShowAddUserModal] = useState(false);
  const [addUserForm, setAddUserForm] = useState<AddUserForm>({
    username: '',
    email: '',
    password: '',
    role: 'user',
    autoApprove: true,
  });
  const [addUserLoading, setAddUserLoading] = useState(false);
  const [addUserError, setAddUserError] = useState<string | null>(null);

  const fetchUsers = async () => {
    try {
      // 'trusted' is not a status, so we fetch all approved and filter client-side
      const params = filter !== 'all' && filter !== 'trusted' ? `?status=${filter}` : '';
      const response = await fetch(`/api/admin/users${params}`, {
        headers: {
          Authorization: `Bearer ${localStorage.getItem('accessToken')}`,
        },
      });
      const data = await response.json();
      let filteredUsers = data.data || [];
      // Filter for trusted users client-side
      if (filter === 'trusted') {
        filteredUsers = filteredUsers.filter((u: User) => u.isTrusted);
      }
      setUsers(filteredUsers);
    } catch (err) {
      console.error('Failed to fetch users:', err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchUsers();
  }, [filter]);

  // Fetch auto-approve setting
  useEffect(() => {
    const fetchAutoApproveSetting = async () => {
      try {
        const response = await fetch('/api/admin/settings/auto-approve', {
          headers: {
            Authorization: `Bearer ${localStorage.getItem('accessToken')}`,
          },
        });
        const data = await response.json();
        setAutoApprove(data.enabled || false);
      } catch (err) {
        console.error('Failed to fetch auto-approve setting:', err);
      }
    };
    fetchAutoApproveSetting();
  }, []);

  const handleToggleAutoApprove = async () => {
    setAutoApproveLoading(true);
    try {
      const response = await fetch('/api/admin/settings/auto-approve', {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${localStorage.getItem('accessToken')}`,
        },
        body: JSON.stringify({ enabled: !autoApprove }),
      });
      const data = await response.json();
      if (data.success) {
        setAutoApprove(data.enabled);
      }
    } catch (err) {
      console.error('Failed to update auto-approve setting:', err);
    } finally {
      setAutoApproveLoading(false);
    }
  };

  const handleApprove = async (userId: number) => {
    setActionLoading(userId);
    try {
      await fetch(`/api/admin/users/${userId}/approve`, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${localStorage.getItem('accessToken')}`,
        },
      });
      await fetchUsers();
    } catch (err) {
      console.error('Failed to approve user:', err);
    } finally {
      setActionLoading(null);
    }
  };

  const handleBan = async (userId: number) => {
    if (!confirm('Are you sure you want to ban this user?')) return;
    setActionLoading(userId);
    try {
      await fetch(`/api/admin/users/${userId}/ban`, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${localStorage.getItem('accessToken')}`,
        },
      });
      await fetchUsers();
    } catch (err) {
      console.error('Failed to ban user:', err);
    } finally {
      setActionLoading(null);
    }
  };

  const handleUnban = async (userId: number) => {
    setActionLoading(userId);
    try {
      await fetch(`/api/admin/users/${userId}/unban`, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${localStorage.getItem('accessToken')}`,
        },
      });
      await fetchUsers();
    } catch (err) {
      console.error('Failed to unban user:', err);
    } finally {
      setActionLoading(null);
    }
  };

  const handleDelete = async (userId: number) => {
    if (!confirm('Are you sure you want to delete this user? This cannot be undone.')) return;
    setActionLoading(userId);
    try {
      await fetch(`/api/admin/users/${userId}`, {
        method: 'DELETE',
        headers: {
          Authorization: `Bearer ${localStorage.getItem('accessToken')}`,
        },
      });
      await fetchUsers();
    } catch (err) {
      console.error('Failed to delete user:', err);
    } finally {
      setActionLoading(null);
    }
  };

  const handleGrantTrust = async (userId: number) => {
    setActionLoading(userId);
    try {
      await fetch(`/api/admin/users/${userId}/trust`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${localStorage.getItem('accessToken')}`,
        },
        body: JSON.stringify({ maxUploadDurationSeconds: 60, autoAcceptUploads: false }),
      });
      await fetchUsers();
    } catch (err) {
      console.error('Failed to grant trust:', err);
    } finally {
      setActionLoading(null);
    }
  };

  const handleRevokeTrust = async (userId: number) => {
    if (!confirm('Are you sure you want to revoke trusted status from this user?')) return;
    setActionLoading(userId);
    try {
      await fetch(`/api/admin/users/${userId}/untrust`, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${localStorage.getItem('accessToken')}`,
        },
      });
      await fetchUsers();
    } catch (err) {
      console.error('Failed to revoke trust:', err);
    } finally {
      setActionLoading(null);
    }
  };

  const openTrustSettings = (user: User) => {
    setTrustModal({
      userId: user.id,
      username: user.username,
      maxUploadDurationSeconds: user.maxUploadDurationSeconds || 60,
      autoAcceptUploads: user.autoAcceptUploads || false,
    });
  };

  const handleSaveTrustSettings = async () => {
    if (!trustModal) return;
    setTrustSettingsLoading(true);
    try {
      await fetch(`/api/admin/users/${trustModal.userId}/upload-settings`, {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${localStorage.getItem('accessToken')}`,
        },
        body: JSON.stringify({
          maxUploadDurationSeconds: trustModal.maxUploadDurationSeconds,
          autoAcceptUploads: trustModal.autoAcceptUploads,
        }),
      });
      setTrustModal(null);
      await fetchUsers();
    } catch (err) {
      console.error('Failed to update trust settings:', err);
    } finally {
      setTrustSettingsLoading(false);
    }
  };

  const handleAddUser = async () => {
    setAddUserError(null);
    setAddUserLoading(true);
    try {
      const response = await fetch('/api/admin/users', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${localStorage.getItem('accessToken')}`,
        },
        body: JSON.stringify(addUserForm),
      });
      const data = await response.json();
      if (!response.ok) {
        setAddUserError(data.error || 'Failed to create user');
        return;
      }
      setShowAddUserModal(false);
      setAddUserForm({
        username: '',
        email: '',
        password: '',
        role: 'user',
        autoApprove: true,
      });
      await fetchUsers();
    } catch (err) {
      console.error('Failed to create user:', err);
      setAddUserError('Failed to create user');
    } finally {
      setAddUserLoading(false);
    }
  };

  const formatDate = (dateStr: string | null) => {
    if (!dateStr) return '-';
    return new Date(dateStr).toLocaleString();
  };

  const getStatusBadge = (status: string) => {
    switch (status) {
      case 'pending':
        return <span className="px-2 py-1 bg-yellow-600/20 text-yellow-400 rounded text-xs">Pending</span>;
      case 'approved':
        return <span className="px-2 py-1 bg-green-600/20 text-green-400 rounded text-xs">Approved</span>;
      case 'banned':
        return <span className="px-2 py-1 bg-red-600/20 text-red-400 rounded text-xs">Banned</span>;
      default:
        return <span className="px-2 py-1 bg-gray-600/20 text-gray-400 rounded text-xs">{status}</span>;
    }
  };

  if (loading) {
    return (
      <div className="flex items-center justify-center h-64">
        <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-purple-500"></div>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
        <h2 className="text-2xl font-bold">User Management</h2>
        <div className="flex flex-col md:flex-row md:items-center gap-3 md:gap-4">
          <button
            onClick={() => setShowAddUserModal(true)}
            className="min-h-[44px] md:min-h-0 px-4 py-2 bg-purple-600 hover:bg-purple-700 text-white rounded-lg flex items-center justify-center gap-2"
          >
            <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 4v16m8-8H4" />
            </svg>
            Add User
          </button>
          {/* Auto-approve toggle */}
          <div className="flex items-center gap-3 bg-gray-800 rounded-lg px-4 py-2">
            <span className="text-sm text-gray-300">Auto-approve verified emails</span>
            <button
              onClick={handleToggleAutoApprove}
              disabled={autoApproveLoading}
              className={`relative inline-flex h-6 w-11 flex-shrink-0 items-center rounded-full transition-colors ${
                autoApprove ? 'bg-green-600' : 'bg-gray-600'
              } ${autoApproveLoading ? 'opacity-50 cursor-not-allowed' : ''}`}
            >
              <span
                className={`inline-block h-4 w-4 transform rounded-full bg-white transition-transform ${
                  autoApprove ? 'translate-x-6' : 'translate-x-1'
                }`}
              />
            </button>
          </div>
          <select
            value={filter}
            onChange={(e) => setFilter(e.target.value as typeof filter)}
            className="min-h-[44px] md:min-h-0 bg-gray-700 text-white rounded-lg px-4 py-2 border border-gray-600 focus:outline-none focus:border-purple-500"
          >
            <option value="all">All Users</option>
            <option value="pending">Pending Approval</option>
            <option value="approved">Approved</option>
            <option value="trusted">Trusted Users</option>
            <option value="banned">Banned</option>
          </select>
        </div>
      </div>

      {users.length === 0 ? (
        <div className="bg-gray-800 rounded-lg p-8 text-center">
          <p className="text-gray-400">No users found</p>
        </div>
      ) : (
        <div className="bg-gray-800 rounded-lg overflow-x-auto">
          <table className="w-full min-w-[640px]">
            <thead>
              <tr className="border-b border-gray-700">
                <th className="px-4 py-3 text-left text-sm font-medium text-gray-400">User</th>
                <th className="px-4 py-3 text-left text-sm font-medium text-gray-400">Role</th>
                <th className="px-4 py-3 text-left text-sm font-medium text-gray-400">Status</th>
                <th className="px-4 py-3 text-left text-sm font-medium text-gray-400">Created</th>
                <th className="px-4 py-3 text-left text-sm font-medium text-gray-400">Last Login</th>
                <th className="px-4 py-3 text-right text-sm font-medium text-gray-400">Actions</th>
              </tr>
            </thead>
            <tbody>
              {users.map((user) => (
                <tr key={user.id} className="border-b border-gray-700/50 hover:bg-gray-700/30">
                  <td className="px-4 py-3">
                    <div className="flex items-center gap-2">
                      <div>
                        <p className="font-medium flex items-center gap-2">
                          {user.username}
                          {user.isTrusted && (
                            <span className="inline-flex items-center px-2 py-0.5 bg-cyan-600/20 text-cyan-400 rounded text-xs gap-1">
                              <svg className="w-3 h-3" fill="currentColor" viewBox="0 0 20 20">
                                <path d="M9.049 2.927c.3-.921 1.603-.921 1.902 0l1.07 3.292a1 1 0 00.95.69h3.462c.969 0 1.371 1.24.588 1.81l-2.8 2.034a1 1 0 00-.364 1.118l1.07 3.292c.3.921-.755 1.688-1.54 1.118l-2.8-2.034a1 1 0 00-1.175 0l-2.8 2.034c-.784.57-1.838-.197-1.539-1.118l1.07-3.292a1 1 0 00-.364-1.118L2.98 8.72c-.783-.57-.38-1.81.588-1.81h3.461a1 1 0 00.951-.69l1.07-3.292z" />
                              </svg>
                              Trusted
                            </span>
                          )}
                        </p>
                        <p className="text-sm text-gray-400">{user.email}</p>
                      </div>
                    </div>
                  </td>
                  <td className="px-4 py-3">
                    <span className={`px-2 py-1 rounded text-xs ${
                      user.role === 'admin' ? 'bg-purple-600/20 text-purple-400' : 'bg-gray-600/20 text-gray-400'
                    }`}>
                      {user.role}
                    </span>
                  </td>
                  <td className="px-4 py-3">{getStatusBadge(user.status)}</td>
                  <td className="px-4 py-3 text-sm text-gray-400">{formatDate(user.createdAt)}</td>
                  <td className="px-4 py-3 text-sm text-gray-400">{formatDate(user.lastLoginAt)}</td>
                  <td className="px-4 py-3">
                    <div className="flex justify-end gap-2 flex-wrap">
                      {user.status === 'pending' && (
                        <button
                          onClick={() => handleApprove(user.id)}
                          disabled={actionLoading === user.id}
                          className="min-h-[44px] md:min-h-0 px-3 py-1 bg-green-600 hover:bg-green-700 text-white rounded text-sm disabled:opacity-50"
                        >
                          Approve
                        </button>
                      )}
                      {user.status === 'approved' && !user.isTrusted && (
                        <button
                          onClick={() => handleGrantTrust(user.id)}
                          disabled={actionLoading === user.id}
                          className="min-h-[44px] md:min-h-0 px-3 py-1 bg-cyan-600 hover:bg-cyan-700 text-white rounded text-sm disabled:opacity-50"
                        >
                          Grant Trust
                        </button>
                      )}
                      {user.isTrusted && (
                        <>
                          <button
                            onClick={() => openTrustSettings(user)}
                            className="min-h-[44px] md:min-h-0 px-3 py-1 bg-cyan-700 hover:bg-cyan-600 text-white rounded text-sm"
                          >
                            Settings
                          </button>
                          <button
                            onClick={() => handleRevokeTrust(user.id)}
                            disabled={actionLoading === user.id}
                            className="min-h-[44px] md:min-h-0 px-3 py-1 bg-orange-600 hover:bg-orange-700 text-white rounded text-sm disabled:opacity-50"
                          >
                            Revoke
                          </button>
                        </>
                      )}
                      {user.status === 'approved' && (
                        <button
                          onClick={() => handleBan(user.id)}
                          disabled={actionLoading === user.id}
                          className="min-h-[44px] md:min-h-0 px-3 py-1 bg-red-600 hover:bg-red-700 text-white rounded text-sm disabled:opacity-50"
                        >
                          Ban
                        </button>
                      )}
                      {user.status === 'banned' && (
                        <button
                          onClick={() => handleUnban(user.id)}
                          disabled={actionLoading === user.id}
                          className="min-h-[44px] md:min-h-0 px-3 py-1 bg-yellow-600 hover:bg-yellow-700 text-white rounded text-sm disabled:opacity-50"
                        >
                          Unban
                        </button>
                      )}
                      <button
                        onClick={() => handleDelete(user.id)}
                        disabled={actionLoading === user.id}
                        className="min-h-[44px] md:min-h-0 px-3 py-1 bg-gray-600 hover:bg-gray-500 text-white rounded text-sm disabled:opacity-50"
                      >
                        Delete
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {/* Trust Settings Modal */}
      {trustModal && (
        <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50">
          <div className="bg-gray-800 rounded-lg p-6 w-full max-w-md">
            <h3 className="text-xl font-bold mb-4">
              Upload Settings for {trustModal.username}
            </h3>

            <div className="space-y-4">
              <div>
                <label className="block text-sm font-medium text-gray-300 mb-2">
                  Max Upload Duration (seconds)
                </label>
                <input
                  type="number"
                  min="1"
                  max="3600"
                  value={trustModal.maxUploadDurationSeconds}
                  onChange={(e) => setTrustModal({
                    ...trustModal,
                    maxUploadDurationSeconds: parseInt(e.target.value) || 60,
                  })}
                  className="w-full bg-gray-700 text-white rounded-lg px-4 py-2 border border-gray-600 focus:outline-none focus:border-purple-500"
                />
                <p className="text-xs text-gray-400 mt-1">
                  Maximum video length allowed (1-3600 seconds)
                </p>
              </div>

              <div className="flex items-center justify-between">
                <div>
                  <label className="block text-sm font-medium text-gray-300">
                    Auto-Accept Uploads
                  </label>
                  <p className="text-xs text-gray-400">
                    Automatically approve this user's uploads
                  </p>
                </div>
                <button
                  onClick={() => setTrustModal({
                    ...trustModal,
                    autoAcceptUploads: !trustModal.autoAcceptUploads,
                  })}
                  className={`relative inline-flex h-6 w-11 items-center rounded-full transition-colors ${
                    trustModal.autoAcceptUploads ? 'bg-green-600' : 'bg-gray-600'
                  }`}
                >
                  <span
                    className={`inline-block h-4 w-4 transform rounded-full bg-white transition-transform ${
                      trustModal.autoAcceptUploads ? 'translate-x-6' : 'translate-x-1'
                    }`}
                  />
                </button>
              </div>
            </div>

            <div className="flex justify-end gap-3 mt-6">
              <button
                onClick={() => setTrustModal(null)}
                className="px-4 py-2 bg-gray-600 hover:bg-gray-500 text-white rounded-lg"
              >
                Cancel
              </button>
              <button
                onClick={handleSaveTrustSettings}
                disabled={trustSettingsLoading}
                className="px-4 py-2 bg-cyan-600 hover:bg-cyan-700 text-white rounded-lg disabled:opacity-50"
              >
                {trustSettingsLoading ? 'Saving...' : 'Save Settings'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Add User Modal */}
      {showAddUserModal && (
        <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50">
          <div className="bg-gray-800 rounded-lg p-6 w-full max-w-md">
            <h3 className="text-xl font-bold mb-4">Add New User</h3>

            {addUserError && (
              <div className="mb-4 p-3 bg-red-600/20 border border-red-600 rounded-lg text-red-400 text-sm">
                {addUserError}
              </div>
            )}

            <div className="space-y-4">
              <div>
                <label className="block text-sm font-medium text-gray-300 mb-2">
                  Username
                </label>
                <input
                  type="text"
                  value={addUserForm.username}
                  onChange={(e) => setAddUserForm({ ...addUserForm, username: e.target.value })}
                  placeholder="username"
                  className="w-full bg-gray-700 text-white rounded-lg px-4 py-2 border border-gray-600 focus:outline-none focus:border-purple-500"
                />
                <p className="text-xs text-gray-400 mt-1">
                  3-30 characters, letters, numbers, underscores, hyphens
                </p>
              </div>

              <div>
                <label className="block text-sm font-medium text-gray-300 mb-2">
                  Email
                </label>
                <input
                  type="email"
                  value={addUserForm.email}
                  onChange={(e) => setAddUserForm({ ...addUserForm, email: e.target.value })}
                  placeholder="user@example.com"
                  className="w-full bg-gray-700 text-white rounded-lg px-4 py-2 border border-gray-600 focus:outline-none focus:border-purple-500"
                />
              </div>

              <div>
                <label className="block text-sm font-medium text-gray-300 mb-2">
                  Password
                </label>
                <input
                  type="password"
                  value={addUserForm.password}
                  onChange={(e) => setAddUserForm({ ...addUserForm, password: e.target.value })}
                  placeholder="********"
                  className="w-full bg-gray-700 text-white rounded-lg px-4 py-2 border border-gray-600 focus:outline-none focus:border-purple-500"
                />
                <p className="text-xs text-gray-400 mt-1">
                  Minimum 8 characters
                </p>
              </div>

              <div>
                <label className="block text-sm font-medium text-gray-300 mb-2">
                  Role
                </label>
                <select
                  value={addUserForm.role}
                  onChange={(e) => setAddUserForm({ ...addUserForm, role: e.target.value as 'admin' | 'user' })}
                  className="w-full bg-gray-700 text-white rounded-lg px-4 py-2 border border-gray-600 focus:outline-none focus:border-purple-500"
                >
                  <option value="user">User</option>
                  <option value="admin">Admin</option>
                </select>
              </div>

              <div className="flex items-center justify-between">
                <div>
                  <label className="block text-sm font-medium text-gray-300">
                    Auto-Approve
                  </label>
                  <p className="text-xs text-gray-400">
                    Immediately approve the user account
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setAddUserForm({ ...addUserForm, autoApprove: !addUserForm.autoApprove })}
                  className={`relative inline-flex h-6 w-11 items-center rounded-full transition-colors ${
                    addUserForm.autoApprove ? 'bg-green-600' : 'bg-gray-600'
                  }`}
                >
                  <span
                    className={`inline-block h-4 w-4 transform rounded-full bg-white transition-transform ${
                      addUserForm.autoApprove ? 'translate-x-6' : 'translate-x-1'
                    }`}
                  />
                </button>
              </div>
            </div>

            <div className="flex justify-end gap-3 mt-6">
              <button
                onClick={() => {
                  setShowAddUserModal(false);
                  setAddUserError(null);
                  setAddUserForm({
                    username: '',
                    email: '',
                    password: '',
                    role: 'user',
                    autoApprove: true,
                  });
                }}
                className="px-4 py-2 bg-gray-600 hover:bg-gray-500 text-white rounded-lg"
              >
                Cancel
              </button>
              <button
                onClick={handleAddUser}
                disabled={addUserLoading || !addUserForm.username || !addUserForm.email || !addUserForm.password}
                className="px-4 py-2 bg-purple-600 hover:bg-purple-700 text-white rounded-lg disabled:opacity-50"
              >
                {addUserLoading ? 'Creating...' : 'Create User'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
