import { useState, useEffect } from 'react';

interface Payment {
  id: number;
  invoiceId: number | null;
  userId: number | null;
  senderEmail: string;
  senderName: string | null;
  amountCAD: number;
  referenceNumber: string | null;
  customMessage: string | null;
  status: string;
  matchConfidence: number | null;
  matchMethod: string | null;
  receivedAt: string;
  processedAt: string | null;
  createdAt: string;
}

interface Invoice {
  id: number;
  userId: number;
  planId: number | null;
  invoiceNumber: string;
  amountCAD: number;
  status: string;
  dueDate: string;
  paidAt: string | null;
  description: string | null;
  createdAt: string;
}

interface Subscription {
  id: number;
  username: string;
  email: string;
  subscriptionStatus: string | null;
  subscriptionPlanId: number | null;
  subscriptionEndDate: string | null;
  lifetimeMember: boolean;
  totalPaidCAD: number;
}

interface Plan {
  id: number;
  name: string;
  displayName: string;
  description: string | null;
  priceCAD: number;
  durationDays: number | null;
  isActive: boolean;
  sortOrder: number;
}

interface Stats {
  subscriptions: {
    activeCount: number;
    gracePeriodCount: number;
    delinquentCount: number;
    lifetimeCount: number;
    noneCount: number;
    totalRevenue: number;
    thisMonthRevenue: number;
  };
  invoices: {
    pendingCount: number;
    pendingTotal: number;
    overdueCount: number;
    overdueTotal: number;
    paidThisMonth: number;
    paidThisMonthTotal: number;
  };
}

interface ImapStatus {
  configured: boolean;
  host: string;
  port: number;
  user: string;
  secure: boolean;
  pollInterval: number;
  isPolling: boolean;
  lastPollTime: string | null;
  lastError: string | null;
}

const formatCurrency = (cents: number) => {
  return `$${(cents / 100).toFixed(2)}`;
};

const formatDate = (dateStr: string) => {
  return new Date(dateStr).toLocaleDateString('en-CA', {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
  });
};

const formatDateTime = (dateStr: string) => {
  return new Date(dateStr).toLocaleString('en-CA', {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
};

export default function Payments() {
  const [activeTab, setActiveTab] = useState<'unmatched' | 'payments' | 'invoices' | 'subscriptions' | 'plans' | 'analytics'>('unmatched');
  const [payments, setPayments] = useState<Payment[]>([]);
  const [invoices, setInvoices] = useState<Invoice[]>([]);
  const [subscriptions, setSubscriptions] = useState<Subscription[]>([]);
  const [plans, setPlans] = useState<Plan[]>([]);
  const [stats, setStats] = useState<Stats | null>(null);
  const [imapStatus, setImapStatus] = useState<ImapStatus | null>(null);
  const [unmatchedCount, setUnmatchedCount] = useState(0);
  const [loading, setLoading] = useState(true);
  const [actionLoading, setActionLoading] = useState<number | null>(null);

  // Modals
  const [showMatchModal, setShowMatchModal] = useState(false);
  const [selectedPayment, setSelectedPayment] = useState<Payment | null>(null);
  // Invoice and Plan modals - placeholders for future implementation
  const [_showInvoiceModal, setShowInvoiceModal] = useState(false);
  const [_selectedInvoice, setSelectedInvoice] = useState<Invoice | null>(null);
  const [_showPlanModal, setShowPlanModal] = useState(false);
  const [_selectedPlan, setSelectedPlan] = useState<Plan | null>(null);

  const token = localStorage.getItem('accessToken');

  const fetchPayments = async (status?: string) => {
    try {
      const url = status
        ? `/api/admin/payments?status=${status}&limit=100`
        : '/api/admin/payments?limit=100';
      const res = await fetch(url, {
        headers: { Authorization: `Bearer ${token}` },
      });
      const data = await res.json();
      setPayments(data.data || []);
      setUnmatchedCount(data.unmatchedCount || 0);
    } catch (err) {
      console.error('Failed to fetch payments:', err);
    }
  };

  const fetchInvoices = async () => {
    try {
      const res = await fetch('/api/admin/invoices?limit=100', {
        headers: { Authorization: `Bearer ${token}` },
      });
      const data = await res.json();
      setInvoices(data.data || []);
    } catch (err) {
      console.error('Failed to fetch invoices:', err);
    }
  };

  const fetchSubscriptions = async () => {
    try {
      const res = await fetch('/api/admin/subscriptions?limit=100', {
        headers: { Authorization: `Bearer ${token}` },
      });
      const data = await res.json();
      setSubscriptions(data.data || []);
    } catch (err) {
      console.error('Failed to fetch subscriptions:', err);
    }
  };

  const fetchPlans = async () => {
    try {
      const res = await fetch('/api/admin/subscription-plans', {
        headers: { Authorization: `Bearer ${token}` },
      });
      const data = await res.json();
      setPlans(data.data || []);
    } catch (err) {
      console.error('Failed to fetch plans:', err);
    }
  };

  const fetchStats = async () => {
    try {
      const res = await fetch('/api/admin/payments/stats', {
        headers: { Authorization: `Bearer ${token}` },
      });
      const data = await res.json();
      setStats(data);
    } catch (err) {
      console.error('Failed to fetch stats:', err);
    }
  };

  const fetchImapStatus = async () => {
    try {
      const res = await fetch('/api/admin/payments/imap/status', {
        headers: { Authorization: `Bearer ${token}` },
      });
      const data = await res.json();
      setImapStatus(data);
    } catch (err) {
      console.error('Failed to fetch IMAP status:', err);
    }
  };

  useEffect(() => {
    const loadData = async () => {
      setLoading(true);
      await Promise.all([
        fetchPayments(activeTab === 'unmatched' ? 'unmatched' : undefined),
        fetchInvoices(),
        fetchSubscriptions(),
        fetchPlans(),
        fetchStats(),
        fetchImapStatus(),
      ]);
      setLoading(false);
    };
    loadData();
  }, []);

  useEffect(() => {
    if (activeTab === 'unmatched') {
      fetchPayments('unmatched');
    } else if (activeTab === 'payments') {
      fetchPayments();
    }
  }, [activeTab]);

  const triggerPoll = async () => {
    setActionLoading(-1);
    try {
      const res = await fetch('/api/admin/payments/imap/poll', {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}` },
      });
      const data = await res.json();
      if (data.success) {
        alert(`Poll complete: ${data.paymentsCreated} payments created, ${data.autoApplied} auto-applied`);
        await fetchPayments(activeTab === 'unmatched' ? 'unmatched' : undefined);
        await fetchImapStatus();
      } else {
        alert('Poll failed: ' + (data.errors?.[0] || 'Unknown error'));
      }
    } catch (err) {
      console.error('Failed to trigger poll:', err);
    } finally {
      setActionLoading(null);
    }
  };

  const getStatusBadge = (status: string) => {
    const styles: Record<string, string> = {
      unmatched: 'bg-yellow-600/20 text-yellow-400',
      matched: 'bg-blue-600/20 text-blue-400',
      applied: 'bg-green-600/20 text-green-400',
      refunded: 'bg-gray-600/20 text-gray-400',
      disputed: 'bg-red-600/20 text-red-400',
      pending: 'bg-yellow-600/20 text-yellow-400',
      paid: 'bg-green-600/20 text-green-400',
      overdue: 'bg-red-600/20 text-red-400',
      cancelled: 'bg-gray-600/20 text-gray-400',
      active: 'bg-green-600/20 text-green-400',
      grace_period: 'bg-yellow-600/20 text-yellow-400',
      delinquent: 'bg-red-600/20 text-red-400',
      lifetime: 'bg-purple-600/20 text-purple-400',
      none: 'bg-gray-600/20 text-gray-400',
    };
    return styles[status] || 'bg-gray-600/20 text-gray-400';
  };

  if (loading) {
    return (
      <div className="flex items-center justify-center h-64">
        <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-purple-500"></div>
      </div>
    );
  }

  const tabs = [
    { id: 'unmatched', label: 'Unmatched', badge: unmatchedCount > 0 ? unmatchedCount : undefined },
    { id: 'payments', label: 'All Payments' },
    { id: 'invoices', label: 'Invoices' },
    { id: 'subscriptions', label: 'Subscriptions' },
    { id: 'plans', label: 'Plans' },
    { id: 'analytics', label: 'Analytics' },
  ];

  return (
    <div className="space-y-6">
      {/* Work in Progress Banner */}
      <div className="bg-amber-600/20 border border-amber-500/50 rounded-lg p-4 flex items-center gap-3">
        <svg className="w-6 h-6 text-amber-400 flex-shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24">
          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 9v2m0 4h.01m-6.938 4h13.856c1.54 0 2.502-1.667 1.732-3L13.732 4c-.77-1.333-2.694-1.333-3.464 0L3.34 16c-.77 1.333.192 3 1.732 3z" />
        </svg>
        <div>
          <h3 className="text-amber-400 font-semibold">Work in Progress</h3>
          <p className="text-amber-300/80 text-sm">This feature is under active development. Some functionality may be incomplete or change.</p>
        </div>
      </div>

      {/* Header */}
      <div className="flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
        <h2 className="text-xl md:text-2xl font-bold text-white">Payments</h2>
        <div className="flex gap-2">
          {imapStatus?.configured && (
            <button
              onClick={triggerPoll}
              disabled={actionLoading === -1}
              className="px-4 py-2 bg-blue-600 hover:bg-blue-700 text-white rounded-lg disabled:opacity-50"
            >
              {actionLoading === -1 ? 'Polling...' : 'Check Inbox'}
            </button>
          )}
        </div>
      </div>

      {/* IMAP Status Banner */}
      {!imapStatus?.configured && (
        <div className="bg-yellow-600/20 border border-yellow-600/50 rounded-lg p-4">
          <p className="text-yellow-400">
            IMAP not configured. Set PAYMENT_IMAP_HOST, PAYMENT_IMAP_USER, and PAYMENT_IMAP_PASS environment variables to enable automatic e-transfer parsing.
          </p>
        </div>
      )}

      {/* Tabs */}
      <div className="border-b border-gray-700 overflow-x-auto">
        <nav className="flex gap-4 min-w-max">
          {tabs.map((tab) => (
            <button
              key={tab.id}
              onClick={() => setActiveTab(tab.id as typeof activeTab)}
              className={`pb-3 px-1 border-b-2 transition-colors ${
                activeTab === tab.id
                  ? 'border-purple-500 text-purple-400'
                  : 'border-transparent text-gray-400 hover:text-white'
              }`}
            >
              {tab.label}
              {tab.badge !== undefined && (
                <span className="ml-2 px-2 py-0.5 text-xs rounded-full bg-red-600 text-white">
                  {tab.badge}
                </span>
              )}
            </button>
          ))}
        </nav>
      </div>

      {/* Tab Content */}
      {activeTab === 'unmatched' && (
        <div className="bg-gray-800 rounded-lg border border-gray-700 overflow-x-auto">
          <table className="w-full min-w-[700px]">
            <thead className="bg-gray-900">
              <tr>
                <th className="px-4 py-3 text-left text-sm text-gray-400">Received</th>
                <th className="px-4 py-3 text-left text-sm text-gray-400">Amount</th>
                <th className="px-4 py-3 text-left text-sm text-gray-400">Sender</th>
                <th className="px-4 py-3 text-left text-sm text-gray-400">Message</th>
                <th className="px-4 py-3 text-left text-sm text-gray-400">Confidence</th>
                <th className="px-4 py-3 text-right text-sm text-gray-400">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-700">
              {payments.filter(p => p.status === 'unmatched').map((payment) => (
                <tr key={payment.id} className="hover:bg-gray-700/30">
                  <td className="px-4 py-3 text-sm text-gray-300">
                    {formatDateTime(payment.receivedAt)}
                  </td>
                  <td className="px-4 py-3 text-sm font-medium text-white">
                    {formatCurrency(payment.amountCAD)}
                  </td>
                  <td className="px-4 py-3 text-sm text-gray-300">
                    <div>{payment.senderName || 'Unknown'}</div>
                    <div className="text-xs text-gray-500">{payment.senderEmail}</div>
                  </td>
                  <td className="px-4 py-3 text-sm text-gray-400 max-w-xs truncate">
                    {payment.customMessage || '-'}
                  </td>
                  <td className="px-4 py-3 text-sm">
                    {payment.matchConfidence ? (
                      <span className={`${payment.matchConfidence >= 0.7 ? 'text-green-400' : 'text-yellow-400'}`}>
                        {Math.round(payment.matchConfidence * 100)}%
                      </span>
                    ) : (
                      <span className="text-gray-500">-</span>
                    )}
                  </td>
                  <td className="px-4 py-3 text-right">
                    <button
                      onClick={() => {
                        setSelectedPayment(payment);
                        setShowMatchModal(true);
                      }}
                      className="px-3 py-1 bg-purple-600 hover:bg-purple-700 text-white rounded text-sm"
                    >
                      Match
                    </button>
                  </td>
                </tr>
              ))}
              {payments.filter(p => p.status === 'unmatched').length === 0 && (
                <tr>
                  <td colSpan={6} className="px-4 py-8 text-center text-gray-500">
                    No unmatched payments
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      )}

      {activeTab === 'payments' && (
        <div className="bg-gray-800 rounded-lg border border-gray-700 overflow-x-auto">
          <table className="w-full min-w-[750px]">
            <thead className="bg-gray-900">
              <tr>
                <th className="px-4 py-3 text-left text-sm text-gray-400">ID</th>
                <th className="px-4 py-3 text-left text-sm text-gray-400">Received</th>
                <th className="px-4 py-3 text-left text-sm text-gray-400">Amount</th>
                <th className="px-4 py-3 text-left text-sm text-gray-400">Sender</th>
                <th className="px-4 py-3 text-left text-sm text-gray-400">Reference</th>
                <th className="px-4 py-3 text-left text-sm text-gray-400">Status</th>
                <th className="px-4 py-3 text-right text-sm text-gray-400">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-700">
              {payments.map((payment) => (
                <tr key={payment.id} className="hover:bg-gray-700/30">
                  <td className="px-4 py-3 text-sm text-gray-400">{payment.id}</td>
                  <td className="px-4 py-3 text-sm text-gray-300">
                    {formatDateTime(payment.receivedAt)}
                  </td>
                  <td className="px-4 py-3 text-sm font-medium text-white">
                    {formatCurrency(payment.amountCAD)}
                  </td>
                  <td className="px-4 py-3 text-sm text-gray-300">
                    <div>{payment.senderName || 'Unknown'}</div>
                    <div className="text-xs text-gray-500">{payment.senderEmail}</div>
                  </td>
                  <td className="px-4 py-3 text-sm text-gray-400">
                    {payment.referenceNumber || '-'}
                  </td>
                  <td className="px-4 py-3">
                    <span className={`px-2 py-1 text-xs rounded ${getStatusBadge(payment.status)}`}>
                      {payment.status}
                    </span>
                  </td>
                  <td className="px-4 py-3 text-right">
                    {payment.status === 'unmatched' && (
                      <button
                        onClick={() => {
                          setSelectedPayment(payment);
                          setShowMatchModal(true);
                        }}
                        className="px-3 py-1 bg-purple-600 hover:bg-purple-700 text-white rounded text-sm"
                      >
                        Match
                      </button>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {activeTab === 'invoices' && (
        <div className="space-y-4">
          <div className="flex justify-end">
            <button
              onClick={() => {
                setSelectedInvoice(null);
                setShowInvoiceModal(true);
              }}
              className="px-4 py-2 bg-purple-600 hover:bg-purple-700 text-white rounded-lg"
            >
              Create Invoice
            </button>
          </div>
          <div className="bg-gray-800 rounded-lg border border-gray-700 overflow-x-auto">
            <table className="w-full min-w-[650px]">
              <thead className="bg-gray-900">
                <tr>
                  <th className="px-4 py-3 text-left text-sm text-gray-400">Invoice #</th>
                  <th className="px-4 py-3 text-left text-sm text-gray-400">User ID</th>
                  <th className="px-4 py-3 text-left text-sm text-gray-400">Amount</th>
                  <th className="px-4 py-3 text-left text-sm text-gray-400">Due Date</th>
                  <th className="px-4 py-3 text-left text-sm text-gray-400">Status</th>
                  <th className="px-4 py-3 text-right text-sm text-gray-400">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-700">
                {invoices.map((invoice) => (
                  <tr key={invoice.id} className="hover:bg-gray-700/30">
                    <td className="px-4 py-3 text-sm font-mono text-white">
                      {invoice.invoiceNumber}
                    </td>
                    <td className="px-4 py-3 text-sm text-gray-300">{invoice.userId}</td>
                    <td className="px-4 py-3 text-sm font-medium text-white">
                      {formatCurrency(invoice.amountCAD)}
                    </td>
                    <td className="px-4 py-3 text-sm text-gray-300">
                      {formatDate(invoice.dueDate)}
                    </td>
                    <td className="px-4 py-3">
                      <span className={`px-2 py-1 text-xs rounded ${getStatusBadge(invoice.status)}`}>
                        {invoice.status}
                      </span>
                    </td>
                    <td className="px-4 py-3 text-right">
                      {invoice.status === 'pending' && (
                        <button
                          onClick={() => {
                            setSelectedInvoice(invoice);
                            setShowInvoiceModal(true);
                          }}
                          className="px-3 py-1 bg-gray-600 hover:bg-gray-700 text-white rounded text-sm"
                        >
                          Edit
                        </button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {activeTab === 'subscriptions' && (
        <div className="bg-gray-800 rounded-lg border border-gray-700 overflow-x-auto">
          <table className="w-full min-w-[750px]">
            <thead className="bg-gray-900">
              <tr>
                <th className="px-4 py-3 text-left text-sm text-gray-400">User</th>
                <th className="px-4 py-3 text-left text-sm text-gray-400">Email</th>
                <th className="px-4 py-3 text-left text-sm text-gray-400">Status</th>
                <th className="px-4 py-3 text-left text-sm text-gray-400">End Date</th>
                <th className="px-4 py-3 text-left text-sm text-gray-400">Total Paid</th>
                <th className="px-4 py-3 text-right text-sm text-gray-400">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-700">
              {subscriptions.map((sub) => (
                <tr key={sub.id} className="hover:bg-gray-700/30">
                  <td className="px-4 py-3 text-sm text-white">{sub.username}</td>
                  <td className="px-4 py-3 text-sm text-gray-300">{sub.email}</td>
                  <td className="px-4 py-3">
                    <span className={`px-2 py-1 text-xs rounded ${getStatusBadge(sub.subscriptionStatus || 'none')}`}>
                      {sub.subscriptionStatus || 'none'}
                      {sub.lifetimeMember && ' (Lifetime)'}
                    </span>
                  </td>
                  <td className="px-4 py-3 text-sm text-gray-300">
                    {sub.subscriptionEndDate ? formatDate(sub.subscriptionEndDate) : '-'}
                  </td>
                  <td className="px-4 py-3 text-sm text-gray-300">
                    {formatCurrency(sub.totalPaidCAD)}
                  </td>
                  <td className="px-4 py-3 text-right space-x-2">
                    {!sub.lifetimeMember && (
                      <>
                        <button
                          onClick={async () => {
                            const days = prompt('Days to extend:');
                            if (!days) return;
                            const res = await fetch(`/api/admin/subscriptions/${sub.id}/extend`, {
                              method: 'POST',
                              headers: {
                                'Content-Type': 'application/json',
                                Authorization: `Bearer ${token}`,
                              },
                              body: JSON.stringify({ days: parseInt(days) }),
                            });
                            if (res.ok) {
                              await fetchSubscriptions();
                            }
                          }}
                          className="px-3 py-1 bg-blue-600 hover:bg-blue-700 text-white rounded text-sm"
                        >
                          Extend
                        </button>
                        <button
                          onClick={async () => {
                            if (!confirm('Grant lifetime access?')) return;
                            const res = await fetch(`/api/admin/subscriptions/${sub.id}/grant-lifetime`, {
                              method: 'POST',
                              headers: {
                                'Content-Type': 'application/json',
                                Authorization: `Bearer ${token}`,
                              },
                              body: JSON.stringify({}),
                            });
                            if (res.ok) {
                              await fetchSubscriptions();
                            }
                          }}
                          className="px-3 py-1 bg-purple-600 hover:bg-purple-700 text-white rounded text-sm"
                        >
                          Lifetime
                        </button>
                      </>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {activeTab === 'plans' && (
        <div className="space-y-4">
          <div className="flex justify-end">
            <button
              onClick={() => {
                setSelectedPlan(null);
                setShowPlanModal(true);
              }}
              className="px-4 py-2 bg-purple-600 hover:bg-purple-700 text-white rounded-lg"
            >
              Add Plan
            </button>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
            {plans.map((plan) => (
              <div
                key={plan.id}
                className={`bg-gray-800 rounded-lg border p-4 ${
                  plan.isActive ? 'border-gray-700' : 'border-gray-800 opacity-50'
                }`}
              >
                <div className="flex justify-between items-start mb-2">
                  <h3 className="font-semibold text-white">{plan.displayName}</h3>
                  {!plan.isActive && (
                    <span className="text-xs text-gray-500">Inactive</span>
                  )}
                </div>
                <div className="text-2xl font-bold text-purple-400 mb-2">
                  {formatCurrency(plan.priceCAD)}
                </div>
                <div className="text-sm text-gray-400 mb-4">
                  {plan.durationDays ? `${plan.durationDays} days` : 'Lifetime'}
                </div>
                {plan.description && (
                  <p className="text-sm text-gray-500 mb-4">{plan.description}</p>
                )}
                <button
                  onClick={() => {
                    setSelectedPlan(plan);
                    setShowPlanModal(true);
                  }}
                  className="w-full px-3 py-2 bg-gray-700 hover:bg-gray-600 text-white rounded text-sm"
                >
                  Edit
                </button>
              </div>
            ))}
          </div>
        </div>
      )}

      {activeTab === 'analytics' && stats && (
        <div className="space-y-6">
          {/* Revenue Stats */}
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <div className="bg-gray-800 rounded-lg border border-gray-700 p-4 md:p-6">
              <div className="text-sm text-gray-400 mb-1">Total Revenue</div>
              <div className="text-2xl md:text-3xl font-bold text-green-400">
                {formatCurrency(stats.subscriptions.totalRevenue)}
              </div>
            </div>
            <div className="bg-gray-800 rounded-lg border border-gray-700 p-4 md:p-6">
              <div className="text-sm text-gray-400 mb-1">This Month</div>
              <div className="text-2xl md:text-3xl font-bold text-purple-400">
                {formatCurrency(stats.subscriptions.thisMonthRevenue)}
              </div>
            </div>
            <div className="bg-gray-800 rounded-lg border border-gray-700 p-4 md:p-6">
              <div className="text-sm text-gray-400 mb-1">Pending Invoices</div>
              <div className="text-2xl md:text-3xl font-bold text-yellow-400">
                {formatCurrency(stats.invoices.pendingTotal)}
              </div>
              <div className="text-xs text-gray-500">{stats.invoices.pendingCount} invoices</div>
            </div>
          </div>

          {/* Subscription Stats */}
          <div className="grid grid-cols-2 md:grid-cols-5 gap-4">
            <div className="bg-gray-800 rounded-lg border border-gray-700 p-4">
              <div className="text-sm text-gray-400 mb-1">Active</div>
              <div className="text-2xl font-bold text-green-400">{stats.subscriptions.activeCount}</div>
            </div>
            <div className="bg-gray-800 rounded-lg border border-gray-700 p-4">
              <div className="text-sm text-gray-400 mb-1">Grace Period</div>
              <div className="text-2xl font-bold text-yellow-400">{stats.subscriptions.gracePeriodCount}</div>
            </div>
            <div className="bg-gray-800 rounded-lg border border-gray-700 p-4">
              <div className="text-sm text-gray-400 mb-1">Delinquent</div>
              <div className="text-2xl font-bold text-red-400">{stats.subscriptions.delinquentCount}</div>
            </div>
            <div className="bg-gray-800 rounded-lg border border-gray-700 p-4">
              <div className="text-sm text-gray-400 mb-1">Lifetime</div>
              <div className="text-2xl font-bold text-purple-400">{stats.subscriptions.lifetimeCount}</div>
            </div>
            <div className="bg-gray-800 rounded-lg border border-gray-700 p-4">
              <div className="text-sm text-gray-400 mb-1">No Subscription</div>
              <div className="text-2xl font-bold text-gray-400">{stats.subscriptions.noneCount}</div>
            </div>
          </div>

          {/* IMAP Status */}
          {imapStatus && (
            <div className="bg-gray-800 rounded-lg border border-gray-700 p-6">
              <h3 className="text-lg font-semibold text-white mb-4">IMAP Status</h3>
              <div className="grid grid-cols-2 md:grid-cols-4 gap-4 text-sm">
                <div>
                  <span className="text-gray-400">Status:</span>{' '}
                  <span className={imapStatus.configured ? 'text-green-400' : 'text-red-400'}>
                    {imapStatus.configured ? 'Configured' : 'Not Configured'}
                  </span>
                </div>
                <div>
                  <span className="text-gray-400">Host:</span>{' '}
                  <span className="text-white">{imapStatus.host}</span>
                </div>
                <div>
                  <span className="text-gray-400">Poll Interval:</span>{' '}
                  <span className="text-white">{imapStatus.pollInterval / 1000}s</span>
                </div>
                <div>
                  <span className="text-gray-400">Last Poll:</span>{' '}
                  <span className="text-white">
                    {imapStatus.lastPollTime ? formatDateTime(imapStatus.lastPollTime) : 'Never'}
                  </span>
                </div>
              </div>
              {imapStatus.lastError && (
                <div className="mt-4 p-3 bg-red-600/20 border border-red-600/50 rounded text-red-400 text-sm">
                  Last Error: {imapStatus.lastError}
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {/* Match Modal Placeholder */}
      {showMatchModal && selectedPayment && (
        <div className="fixed inset-0 z-50 flex items-center justify-center">
          <div className="absolute inset-0 bg-black/70" onClick={() => setShowMatchModal(false)} />
          <div className="relative bg-gray-900 rounded-xl w-full max-w-lg mx-4 border border-gray-700 p-6">
            <h3 className="text-lg font-semibold text-white mb-4">Match Payment</h3>
            <div className="space-y-3 text-sm">
              <div>
                <span className="text-gray-400">Amount:</span>{' '}
                <span className="text-white font-medium">{formatCurrency(selectedPayment.amountCAD)}</span>
              </div>
              <div>
                <span className="text-gray-400">From:</span>{' '}
                <span className="text-white">{selectedPayment.senderName || selectedPayment.senderEmail}</span>
              </div>
              <div>
                <span className="text-gray-400">Message:</span>{' '}
                <span className="text-white">{selectedPayment.customMessage || '-'}</span>
              </div>
            </div>
            <div className="mt-4 p-3 bg-gray-800 rounded text-gray-400 text-sm">
              Full matching modal with user search would go here. For now, use API directly.
            </div>
            <div className="flex justify-end gap-2 mt-6">
              <button
                onClick={() => setShowMatchModal(false)}
                className="px-4 py-2 bg-gray-700 hover:bg-gray-600 text-white rounded"
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
