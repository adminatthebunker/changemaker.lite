import { useState, useEffect, useCallback } from 'react';
import { Table, Button, Space, App, Modal, Form, Input, InputNumber, Select, Switch, Tag, Popconfirm, Grid } from 'antd';
import { PlusOutlined, SyncOutlined, EditOutlined, DeleteOutlined, PictureOutlined } from '@ant-design/icons';
import { useNavigate, useOutletContext } from 'react-router-dom';
import { api } from '@/lib/api';
import type { Product, PaginationMeta, ProductType, AppOutletContext } from '@/types/api';


export default function ProductsPage() {
  const navigate = useNavigate();
  const { setPageHeader } = useOutletContext<AppOutletContext>();
  const [products, setProducts] = useState<Product[]>([]);
  const screens = Grid.useBreakpoint();
  const isMobile = !screens.md;
  const [pagination, setPagination] = useState<PaginationMeta>({ page: 1, limit: 20, total: 0, totalPages: 0 });
  const [loading, setLoading] = useState(false);
  const [modalOpen, setModalOpen] = useState(false);
  const [editingProduct, setEditingProduct] = useState<Product | null>(null);
  const [form] = Form.useForm();
  const { message } = App.useApp();

  const fetchProducts = useCallback(async (page = 1) => {
    setLoading(true);
    try {
      const { data } = await api.get('/payments/admin/products', { params: { page, limit: 20 } });
      setProducts(data.products);
      setPagination(data.pagination);
    } catch {
      message.error('Failed to load products');
    } finally {
      setLoading(false);
    }
  }, [message]);

  useEffect(() => { fetchProducts(); }, [fetchProducts]);

  useEffect(() => {
    setPageHeader({ title: 'Products' });
    return () => setPageHeader(null);
  }, [setPageHeader]);

  const handleSubmit = async () => {
    try {
      const values = await form.validateFields();
      // Convert price to cents
      values.priceCAD = Math.round(values.priceCAD * 100);
      if (editingProduct) {
        await api.put(`/payments/admin/products/${editingProduct.id}`, values);
        message.success('Product updated');
      } else {
        await api.post('/payments/admin/products', values);
        message.success('Product created');
      }
      setModalOpen(false);
      form.resetFields();
      setEditingProduct(null);
      fetchProducts(pagination.page);
    } catch {
      message.error('Failed to save product');
    }
  };

  const handleEdit = (product: Product) => {
    setEditingProduct(product);
    form.setFieldsValue({
      ...product,
      priceCAD: product.priceCAD / 100,
    });
    setModalOpen(true);
  };

  const handleDelete = async (id: string) => {
    try {
      await api.delete(`/payments/admin/products/${id}`);
      message.success('Product deleted');
      fetchProducts(pagination.page);
    } catch {
      message.error('Failed to delete product');
    }
  };

  const handleSyncStripe = async (id: string) => {
    try {
      await api.post(`/payments/admin/products/${id}/sync-stripe`);
      message.success('Synced to Stripe');
      fetchProducts(pagination.page);
    } catch {
      message.error('Failed to sync to Stripe');
    }
  };

  const typeColors: Record<ProductType, string> = {
    DIGITAL: 'blue',
    EVENT: 'green',
    DONATION: 'purple',
  };

  const columns = [
    { title: 'Title', dataIndex: 'title', key: 'title' },
    { title: 'Slug', dataIndex: 'slug', key: 'slug' },
    {
      title: 'Type',
      dataIndex: 'type',
      key: 'type',
      render: (t: ProductType) => <Tag color={typeColors[t]}>{t}</Tag>,
    },
    {
      title: 'Price',
      dataIndex: 'priceCAD',
      key: 'price',
      render: (v: number) => `$${(v / 100).toFixed(2)}`,
    },
    {
      title: 'Sales',
      key: 'sales',
      render: (_: unknown, r: Product) => r.maxPurchases ? `${r.purchaseCount}/${r.maxPurchases}` : r.purchaseCount,
    },
    {
      title: 'Active',
      dataIndex: 'isActive',
      key: 'active',
      render: (v: boolean) => <Tag color={v ? 'green' : 'red'}>{v ? 'Active' : 'Inactive'}</Tag>,
    },
    {
      title: 'Stripe',
      key: 'stripe',
      render: (_: unknown, r: Product) => r.stripeProductId
        ? <Tag color="green">Synced</Tag>
        : <Tag>Not synced</Tag>,
    },
    {
      title: 'Actions',
      key: 'actions',
      render: (_: unknown, r: Product) => (
        <Space>
          <Button size="small" icon={<EditOutlined />} onClick={() => handleEdit(r)} />
          <Button size="small" icon={<SyncOutlined />} onClick={() => handleSyncStripe(r.id)} title="Sync to Stripe" />
          <Button size="small" icon={<PictureOutlined />} onClick={() => navigate('/app/media/gallery-ads')} title="View Gallery Ad" />
          <Popconfirm title="Delete this product?" onConfirm={() => handleDelete(r.id)}>
            <Button size="small" danger icon={<DeleteOutlined />} />
          </Popconfirm>
        </Space>
      ),
    },
  ];

  return (
    <div>
      <div style={{ display: 'flex', justifyContent: 'flex-end', alignItems: 'center', marginBottom: 16 }}>
        <Button
          type="primary"
          icon={<PlusOutlined />}
          onClick={() => {
            setEditingProduct(null);
            form.resetFields();
            setModalOpen(true);
          }}
        >
          Add Product
        </Button>
      </div>

      <Table
        dataSource={products}
        columns={columns}
        rowKey="id"
        loading={loading}
        pagination={{
          current: pagination.page,
          pageSize: pagination.limit,
          total: pagination.total,
          onChange: (p) => fetchProducts(p),
        }}
      />

      <Modal
        title={editingProduct ? 'Edit Product' : 'Create Product'}
        open={modalOpen}
        onOk={handleSubmit}
        onCancel={() => { setModalOpen(false); setEditingProduct(null); form.resetFields(); }}
        width={isMobile ? '95vw' : 600}
      >
        <Form form={form} layout="vertical" initialValues={{ type: 'DIGITAL', isActive: true }}>
          <Form.Item name="title" label="Title" rules={[{ required: true }]}>
            <Input />
          </Form.Item>
          <Form.Item name="slug" label="Slug" rules={[{ required: true, pattern: /^[a-z0-9-]+$/, message: 'lowercase, numbers, dashes only' }]}>
            <Input />
          </Form.Item>
          <Form.Item name="description" label="Description">
            <Input.TextArea rows={3} />
          </Form.Item>
          <Form.Item name="priceCAD" label="Price (CAD)" rules={[{ required: true }]}>
            <InputNumber min={0} step={0.01} prefix="$" style={{ width: '100%' }} />
          </Form.Item>
          <Form.Item name="type" label="Type" rules={[{ required: true }]}>
            <Select options={[
              { value: 'DIGITAL', label: 'Digital Product' },
              { value: 'EVENT', label: 'Event Ticket' },
              { value: 'DONATION', label: 'Donation' },
            ]} />
          </Form.Item>
          <Form.Item name="imageUrl" label="Image URL">
            <Input placeholder="https://..." />
          </Form.Item>
          <Form.Item name="downloadUrl" label="Download URL (for digital products)">
            <Input placeholder="File path or URL" />
          </Form.Item>
          <Form.Item name="maxPurchases" label="Max Purchases (capacity limit)">
            <InputNumber min={1} style={{ width: '100%' }} />
          </Form.Item>
          <Form.Item name="isActive" label="Active" valuePropName="checked">
            <Switch />
          </Form.Item>
        </Form>
      </Modal>
    </div>
  );
}
