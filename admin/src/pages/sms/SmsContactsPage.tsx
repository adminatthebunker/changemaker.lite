import { useState, useEffect, useCallback } from 'react';
import { Table, Button, Modal, Form, Input, Space, Drawer, Upload, App, Typography, Popconfirm, Tabs, Select } from 'antd';
import { PlusOutlined, UploadOutlined, PhoneOutlined, DeleteOutlined, ImportOutlined, DatabaseOutlined, UserOutlined, EnvironmentOutlined, CalendarOutlined, MessageOutlined, ContactsOutlined } from '@ant-design/icons';
import type { ColumnsType } from 'antd/es/table';
import { api } from '@/lib/api';
import type { SmsContactList, SmsContactListEntry, SmsPaginatedResponse } from '@/types/sms';
import type { AppOutletContext } from '@/types/api';
import { useOutletContext } from 'react-router-dom';

const { Text } = Typography;
const { TextArea } = Input;

interface PreviewResult {
  total: number;
  sample: { phone: string; name?: string }[];
}

export default function SmsContactsPage() {
  const { setPageHeader } = useOutletContext<AppOutletContext>();
  const { message } = App.useApp();

  const [lists, setLists] = useState<SmsContactList[]>([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const [loading, setLoading] = useState(true);
  const [createOpen, setCreateOpen] = useState(false);
  const [importOpen, setImportOpen] = useState(false);
  const [importListId, setImportListId] = useState<string | null>(null);
  const [csvText, setCsvText] = useState('');
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [selectedList, setSelectedList] = useState<SmsContactList | null>(null);
  const [entries, setEntries] = useState<SmsContactListEntry[]>([]);
  const [entriesTotal, setEntriesTotal] = useState(0);
  const [entriesPage, setEntriesPage] = useState(1);
  const [entriesLoading, setEntriesLoading] = useState(false);
  const [createForm] = Form.useForm();

  // Import modal state
  const [preview, setPreview] = useState<PreviewResult | null>(null);
  const [previewLoading, setPreviewLoading] = useState(false);
  const [importLoading, setImportLoading] = useState(false);

  // Filter state for each tab
  const [userRole, setUserRole] = useState<string | undefined>();
  const [addrProvince, setAddrProvince] = useState<string | undefined>();
  const [addrSupportLevel, setAddrSupportLevel] = useState<string | undefined>();
  const [signupShiftId, setSignupShiftId] = useState<string | undefined>();
  const [convCampaignId, setConvCampaignId] = useState<string | undefined>();
  const [convResponseType, setConvResponseType] = useState<string | undefined>();
  const [contactTag, setContactTag] = useState<string | undefined>();
  const [contactSupportLevel, setContactSupportLevel] = useState<string | undefined>();

  // Dropdown options loaded from API
  const [shifts, setShifts] = useState<{ id: string; title: string }[]>([]);
  const [smsCampaigns, setSmsCampaigns] = useState<{ id: string; name: string }[]>([]);

  useEffect(() => {
    setPageHeader({ title: 'SMS Contacts', subtitle: 'Manage contact lists for SMS campaigns' });
  }, [setPageHeader]);

  const fetchLists = useCallback(async () => {
    setLoading(true);
    try {
      const { data } = await api.get<SmsPaginatedResponse<SmsContactList>>('/sms/contacts', { params: { page, limit: 50 } });
      setLists(data.items);
      setTotal(data.total);
    } finally {
      setLoading(false);
    }
  }, [page]);

  useEffect(() => { fetchLists(); }, [fetchLists]);

  const fetchEntries = useCallback(async (listId: string, p = 1) => {
    setEntriesLoading(true);
    try {
      const { data } = await api.get<SmsPaginatedResponse<SmsContactListEntry>>(`/sms/contacts/${listId}/entries`, { params: { page: p, limit: 100 } });
      setEntries(data.items);
      setEntriesTotal(data.total);
      setEntriesPage(p);
    } finally {
      setEntriesLoading(false);
    }
  }, []);

  // Load shifts and SMS campaigns for filter dropdowns when import modal opens
  const loadFilterOptions = useCallback(async () => {
    try {
      const [shiftsRes, campaignsRes] = await Promise.all([
        api.get('/map/shifts', { params: { limit: 100 } }),
        api.get('/sms/campaigns', { params: { limit: 100 } }),
      ]);
      setShifts((shiftsRes.data.items || []).map((s: { id: string; title: string }) => ({ id: s.id, title: s.title })));
      setSmsCampaigns((campaignsRes.data.items || []).map((c: { id: string; name: string }) => ({ id: c.id, name: c.name })));
    } catch {
      // Silently fail — dropdowns will be empty
    }
  }, []);

  const handleCreate = async (values: { name: string }) => {
    try {
      await api.post('/sms/contacts', values);
      message.success('Contact list created');
      setCreateOpen(false);
      createForm.resetFields();
      fetchLists();
    } catch {
      message.error('Failed to create list');
    }
  };

  const handleArchive = async (id: string) => {
    try {
      await api.delete(`/sms/contacts/${id}`);
      message.success('List archived');
      fetchLists();
    } catch {
      message.error('Failed to archive list');
    }
  };

  const handleImportCsv = async () => {
    if (!importListId || !csvText.trim()) return;
    setImportLoading(true);
    try {
      const { data } = await api.post(`/sms/contacts/${importListId}/import-csv`, { csv: csvText });
      message.success(`Imported ${data.imported} contacts (${data.skipped} skipped)`);
      setImportOpen(false);
      resetImportState();
      fetchLists();
      if (selectedList?.id === importListId) fetchEntries(importListId);
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Import failed';
      message.error(msg);
    } finally {
      setImportLoading(false);
    }
  };

  const handleImportFromPhone = async () => {
    if (!importListId) return;
    setImportLoading(true);
    try {
      const { data } = await api.post(`/sms/contacts/${importListId}/import-phone`);
      message.success(`Imported ${data.imported} contacts from phone`);
      setImportOpen(false);
      resetImportState();
      fetchLists();
      if (selectedList?.id === importListId) fetchEntries(importListId);
    } catch {
      message.error('Failed to import from phone');
    } finally {
      setImportLoading(false);
    }
  };

  const handleDeleteEntry = async (entryId: string) => {
    if (!selectedList) return;
    try {
      await api.delete(`/sms/contacts/${selectedList.id}/entries/${entryId}`);
      message.success('Entry removed');
      fetchEntries(selectedList.id, entriesPage);
      fetchLists();
    } catch {
      message.error('Failed to remove entry');
    }
  };

  const openDrawer = (list: SmsContactList) => {
    setSelectedList(list);
    setDrawerOpen(true);
    fetchEntries(list.id);
  };

  const openImportModal = (listId: string) => {
    setImportListId(listId);
    setImportOpen(true);
    loadFilterOptions();
  };

  const resetImportState = () => {
    setCsvText('');
    setPreview(null);
    setUserRole(undefined);
    setAddrProvince(undefined);
    setAddrSupportLevel(undefined);
    setSignupShiftId(undefined);
    setConvCampaignId(undefined);
    setConvResponseType(undefined);
    setContactTag(undefined);
    setContactSupportLevel(undefined);
  };

  // Preview handlers for each source
  const handlePreview = async (source: string) => {
    setPreviewLoading(true);
    setPreview(null);
    try {
      let params: Record<string, string> = {};
      switch (source) {
        case 'users':
          if (userRole) params.role = userRole;
          break;
        case 'addresses':
          if (addrProvince) params.province = addrProvince;
          if (addrSupportLevel) params.supportLevel = addrSupportLevel;
          break;
        case 'signups':
          if (signupShiftId) params.shiftId = signupShiftId;
          break;
        case 'conversations':
          if (convCampaignId) params.campaignId = convCampaignId;
          if (convResponseType) params.responseType = convResponseType;
          break;
        case 'contacts':
          if (contactTag) params.tag = contactTag;
          if (contactSupportLevel) params.supportLevel = contactSupportLevel;
          break;
      }
      const { data } = await api.get<PreviewResult>(`/sms/contacts/preview-${source}`, { params });
      setPreview(data);
    } catch {
      message.error('Failed to load preview');
    } finally {
      setPreviewLoading(false);
    }
  };

  // Import handlers for each source
  const handleDatabaseImport = async (source: string) => {
    if (!importListId) return;
    setImportLoading(true);
    try {
      let body: Record<string, string | undefined> = {};
      switch (source) {
        case 'users':
          body = { role: userRole };
          break;
        case 'addresses':
          body = { province: addrProvince, supportLevel: addrSupportLevel };
          break;
        case 'signups':
          body = { shiftId: signupShiftId };
          break;
        case 'conversations':
          body = { campaignId: convCampaignId, responseType: convResponseType };
          break;
        case 'contacts':
          body = { tag: contactTag, supportLevel: contactSupportLevel };
          break;
      }
      const { data } = await api.post(`/sms/contacts/${importListId}/import-${source}`, body);
      message.success(`Imported ${data.imported} contacts (${data.skipped} skipped)`);
      setImportOpen(false);
      resetImportState();
      fetchLists();
      if (selectedList?.id === importListId) fetchEntries(importListId);
    } catch {
      message.error('Import failed');
    } finally {
      setImportLoading(false);
    }
  };

  // Render a preview table + import button for a database source tab
  const renderPreviewSection = (source: string) => (
    <div style={{ marginTop: 12 }}>
      <Space>
        <Button onClick={() => handlePreview(source)} loading={previewLoading}>Preview</Button>
      </Space>
      {preview && (
        <div style={{ marginTop: 12 }}>
          <Text strong>{preview.total} contact{preview.total !== 1 ? 's' : ''} found</Text>
          {preview.sample.length > 0 && (
            <Table
              rowKey="phone"
              size="small"
              pagination={false}
              style={{ marginTop: 8 }}
              dataSource={preview.sample}
              columns={[
                { title: 'Phone', dataIndex: 'phone', width: 140 },
                { title: 'Name', dataIndex: 'name', render: (v: string) => v || <Text type="secondary">-</Text> },
              ]}
            />
          )}
          <Button
            type="primary"
            style={{ marginTop: 12 }}
            onClick={() => handleDatabaseImport(source)}
            loading={importLoading}
            disabled={preview.total === 0}
          >
            Import {preview.total} contact{preview.total !== 1 ? 's' : ''}
          </Button>
        </div>
      )}
    </div>
  );

  const columns: ColumnsType<SmsContactList> = [
    {
      title: 'Name',
      dataIndex: 'name',
      render: (name, record) => <a onClick={() => openDrawer(record)}>{name}</a>,
    },
    { title: 'Contacts', dataIndex: 'totalContacts', width: 100 },
    {
      title: 'Source',
      dataIndex: 'originalFilename',
      render: (f) => f || <Text type="secondary">Manual</Text>,
    },
    {
      title: 'Created',
      dataIndex: 'createdAt',
      render: (d) => new Date(d).toLocaleDateString(),
      width: 120,
    },
    {
      title: 'Actions',
      width: 160,
      render: (_, record) => (
        <Space>
          <Button size="small" icon={<DatabaseOutlined />} onClick={() => openImportModal(record.id)}>Import</Button>
          <Popconfirm title="Archive this list?" onConfirm={() => handleArchive(record.id)}>
            <Button size="small" danger icon={<DeleteOutlined />} />
          </Popconfirm>
        </Space>
      ),
    },
  ];

  const entryColumns: ColumnsType<SmsContactListEntry> = [
    { title: 'Phone', dataIndex: 'phone', width: 140 },
    { title: 'Name', dataIndex: 'name', render: (v) => v || <Text type="secondary">-</Text> },
    { title: 'Email', dataIndex: 'email', render: (v) => v || <Text type="secondary">-</Text> },
    {
      title: '',
      width: 40,
      render: (_, record) => (
        <Popconfirm title="Remove?" onConfirm={() => handleDeleteEntry(record.id)}>
          <Button size="small" type="text" danger icon={<DeleteOutlined />} />
        </Popconfirm>
      ),
    },
  ];

  const supportLevelOptions = [
    { value: 'LEVEL_1', label: 'Level 1 (Strong Support)' },
    { value: 'LEVEL_2', label: 'Level 2 (Leaning Support)' },
    { value: 'LEVEL_3', label: 'Level 3 (Undecided)' },
    { value: 'LEVEL_4', label: 'Level 4 (Opposition)' },
  ];

  const responseTypeOptions = [
    { value: 'POSITIVE', label: 'Positive' },
    { value: 'NEGATIVE', label: 'Negative' },
    { value: 'QUESTION', label: 'Question' },
    { value: 'NEUTRAL', label: 'Neutral' },
  ];

  const roleOptions = [
    { value: 'USER', label: 'User' },
    { value: 'TEMP', label: 'Temp' },
    { value: 'SUPER_ADMIN', label: 'Super Admin' },
    { value: 'INFLUENCE_ADMIN', label: 'Influence Admin' },
    { value: 'MAP_ADMIN', label: 'Map Admin' },
  ];

  return (
    <>
      <Space style={{ marginBottom: 16 }}>
        <Button type="primary" icon={<PlusOutlined />} onClick={() => setCreateOpen(true)}>New List</Button>
      </Space>

      <Table
        rowKey="id"
        columns={columns}
        dataSource={lists}
        loading={loading}
        pagination={{ current: page, total, pageSize: 50, onChange: setPage }}
        size="middle"
      />

      {/* Create List Modal */}
      <Modal
        title="New Contact List"
        open={createOpen}
        onCancel={() => setCreateOpen(false)}
        onOk={() => createForm.submit()}
      >
        <Form form={createForm} layout="vertical" onFinish={handleCreate}>
          <Form.Item name="name" label="List Name" rules={[{ required: true }]}>
            <Input placeholder="e.g. Ward 6 Supporters" />
          </Form.Item>
        </Form>
      </Modal>

      {/* Unified Import Modal */}
      <Modal
        title="Import Contacts"
        open={importOpen}
        onCancel={() => { setImportOpen(false); resetImportState(); }}
        footer={null}
        width={640}
        destroyOnClose
      >
        <Tabs
          onChange={() => setPreview(null)}
          items={[
            {
              key: 'csv',
              label: <span><UploadOutlined /> CSV</span>,
              children: (
                <>
                  <Text type="secondary" style={{ display: 'block', marginBottom: 12 }}>
                    Paste CSV text or upload a file. First row = headers. Expected: phone (required), name, email.
                  </Text>
                  <Upload
                    accept=".csv,.tsv,.txt"
                    maxCount={1}
                    beforeUpload={(file) => {
                      const reader = new FileReader();
                      reader.onload = (e) => setCsvText(e.target?.result as string || '');
                      reader.readAsText(file);
                      return false;
                    }}
                    showUploadList={false}
                  >
                    <Button icon={<ImportOutlined />}>Load from file</Button>
                  </Upload>
                  <TextArea
                    rows={8}
                    value={csvText}
                    onChange={(e) => setCsvText(e.target.value)}
                    placeholder="phone,name,email&#10;5551234567,John Doe,john@example.com"
                    style={{ marginTop: 12, fontFamily: 'monospace' }}
                  />
                  <Button
                    type="primary"
                    style={{ marginTop: 12 }}
                    onClick={handleImportCsv}
                    loading={importLoading}
                    disabled={!csvText.trim()}
                  >
                    Import CSV
                  </Button>
                </>
              ),
            },
            {
              key: 'phone',
              label: <span><PhoneOutlined /> Phone Book</span>,
              children: (
                <>
                  <Text type="secondary" style={{ display: 'block', marginBottom: 12 }}>
                    Import contacts from the connected Android phone address book via Termux API.
                  </Text>
                  <Button
                    type="primary"
                    icon={<PhoneOutlined />}
                    onClick={handleImportFromPhone}
                    loading={importLoading}
                  >
                    Import from Phone
                  </Button>
                </>
              ),
            },
            {
              key: 'users',
              label: <span><UserOutlined /> Users</span>,
              children: (
                <>
                  <Text type="secondary" style={{ display: 'block', marginBottom: 12 }}>
                    Import platform users who have phone numbers on file.
                  </Text>
                  <Select
                    placeholder="Filter by role (optional)"
                    allowClear
                    style={{ width: '100%' }}
                    value={userRole}
                    onChange={setUserRole}
                    options={roleOptions}
                  />
                  {renderPreviewSection('users')}
                </>
              ),
            },
            {
              key: 'addresses',
              label: <span><EnvironmentOutlined /> Addresses</span>,
              children: (
                <>
                  <Text type="secondary" style={{ display: 'block', marginBottom: 12 }}>
                    Import from map addresses that have phone numbers.
                  </Text>
                  <Space direction="vertical" style={{ width: '100%' }}>
                    <Input
                      placeholder="Province code (e.g. AB, ON)"
                      allowClear
                      value={addrProvince}
                      onChange={(e) => setAddrProvince(e.target.value || undefined)}
                    />
                    <Select
                      placeholder="Support level (optional)"
                      allowClear
                      style={{ width: '100%' }}
                      value={addrSupportLevel}
                      onChange={setAddrSupportLevel}
                      options={supportLevelOptions}
                    />
                  </Space>
                  {renderPreviewSection('addresses')}
                </>
              ),
            },
            {
              key: 'signups',
              label: <span><CalendarOutlined /> Shift Signups</span>,
              children: (
                <>
                  <Text type="secondary" style={{ display: 'block', marginBottom: 12 }}>
                    Import from volunteer shift signups with phone numbers.
                  </Text>
                  <Select
                    placeholder="Filter by shift (optional)"
                    allowClear
                    showSearch
                    optionFilterProp="label"
                    style={{ width: '100%' }}
                    value={signupShiftId}
                    onChange={setSignupShiftId}
                    options={shifts.map((s) => ({ value: s.id, label: s.title }))}
                  />
                  {renderPreviewSection('signups')}
                </>
              ),
            },
            {
              key: 'conversations',
              label: <span><MessageOutlined /> Conversations</span>,
              children: (
                <>
                  <Text type="secondary" style={{ display: 'block', marginBottom: 12 }}>
                    Import from SMS conversations (excludes opted-out contacts).
                  </Text>
                  <Space direction="vertical" style={{ width: '100%' }}>
                    <Select
                      placeholder="Filter by SMS campaign (optional)"
                      allowClear
                      showSearch
                      optionFilterProp="label"
                      style={{ width: '100%' }}
                      value={convCampaignId}
                      onChange={setConvCampaignId}
                      options={smsCampaigns.map((c) => ({ value: c.id, label: c.name }))}
                    />
                    <Select
                      placeholder="Filter by response type (optional)"
                      allowClear
                      style={{ width: '100%' }}
                      value={convResponseType}
                      onChange={setConvResponseType}
                      options={responseTypeOptions}
                    />
                  </Space>
                  {renderPreviewSection('conversations')}
                </>
              ),
            },
            {
              key: 'contacts',
              label: <span><ContactsOutlined /> CRM Contacts</span>,
              children: (
                <>
                  <Text type="secondary" style={{ display: 'block', marginBottom: 12 }}>
                    Import from CRM contacts with phone numbers (respects opt-out / do-not-contact flags).
                  </Text>
                  <Space direction="vertical" style={{ width: '100%' }}>
                    <Input
                      placeholder="Tag name (optional)"
                      allowClear
                      value={contactTag}
                      onChange={(e) => setContactTag(e.target.value || undefined)}
                    />
                    <Select
                      placeholder="Support level (optional)"
                      allowClear
                      style={{ width: '100%' }}
                      value={contactSupportLevel}
                      onChange={setContactSupportLevel}
                      options={supportLevelOptions}
                    />
                  </Space>
                  {renderPreviewSection('contacts')}
                </>
              ),
            },
          ]}
        />
      </Modal>

      {/* Entries Drawer */}
      <Drawer
        title={selectedList ? `${selectedList.name} (${selectedList.totalContacts} contacts)` : 'Entries'}
        open={drawerOpen}
        onClose={() => setDrawerOpen(false)}
        width={600}
      >
        <Table
          rowKey="id"
          columns={entryColumns}
          dataSource={entries}
          loading={entriesLoading}
          pagination={{
            current: entriesPage,
            total: entriesTotal,
            pageSize: 100,
            onChange: (p) => selectedList && fetchEntries(selectedList.id, p),
          }}
          size="small"
        />
      </Drawer>
    </>
  );
}
