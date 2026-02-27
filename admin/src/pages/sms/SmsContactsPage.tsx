import { useState, useEffect, useCallback } from 'react';
import { Table, Button, Modal, Form, Input, Space, Drawer, Upload, App, Typography, Popconfirm } from 'antd';
import { PlusOutlined, UploadOutlined, PhoneOutlined, DeleteOutlined, ImportOutlined } from '@ant-design/icons';
import type { ColumnsType } from 'antd/es/table';
import { api } from '@/lib/api';
import type { SmsContactList, SmsContactListEntry, SmsPaginatedResponse } from '@/types/sms';
import type { AppOutletContext } from '@/types/api';
import { useOutletContext } from 'react-router-dom';

const { Text } = Typography;
const { TextArea } = Input;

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
    try {
      const { data } = await api.post(`/sms/contacts/${importListId}/import-csv`, { csv: csvText });
      message.success(`Imported ${data.imported} contacts (${data.skipped} skipped)`);
      setImportOpen(false);
      setCsvText('');
      fetchLists();
      if (selectedList?.id === importListId) fetchEntries(importListId);
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Import failed';
      message.error(msg);
    }
  };

  const handleImportFromPhone = async (listId: string) => {
    try {
      const { data } = await api.post(`/sms/contacts/${listId}/import-phone`);
      message.success(`Imported ${data.imported} contacts from phone`);
      fetchLists();
      if (selectedList?.id === listId) fetchEntries(listId);
    } catch {
      message.error('Failed to import from phone');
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
      width: 200,
      render: (_, record) => (
        <Space>
          <Button size="small" icon={<UploadOutlined />} onClick={() => { setImportListId(record.id); setImportOpen(true); }}>Import CSV</Button>
          <Button size="small" icon={<PhoneOutlined />} onClick={() => handleImportFromPhone(record.id)}>From Phone</Button>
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

      {/* CSV Import Modal */}
      <Modal
        title="Import CSV"
        open={importOpen}
        onCancel={() => { setImportOpen(false); setCsvText(''); }}
        onOk={handleImportCsv}
        okText="Import"
        width={600}
      >
        <Text type="secondary" style={{ display: 'block', marginBottom: 12 }}>
          Paste CSV text below. First row should be headers. Expected columns: phone (required), name, email. Other columns become custom fields.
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
          rows={10}
          value={csvText}
          onChange={(e) => setCsvText(e.target.value)}
          placeholder="phone,name,email&#10;5551234567,John Doe,john@example.com"
          style={{ marginTop: 12, fontFamily: 'monospace' }}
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
