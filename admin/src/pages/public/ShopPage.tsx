import { useState, useEffect } from 'react';
import { Card, Row, Col, Button, Typography, Tag, Spin, Select, Space, App } from 'antd';
import { ShoppingCartOutlined } from '@ant-design/icons';
import axios from 'axios';
import { useAuthStore } from '@/stores/auth.store';
import { useSettingsStore } from '@/stores/settings.store';
import type { Product, ProductType } from '@/types/api';

const { Title, Text, Paragraph } = Typography;

export default function ShopPage() {
  const [products, setProducts] = useState<Product[]>([]);
  const [loading, setLoading] = useState(true);
  const [typeFilter, setTypeFilter] = useState<string>();
  const { user, isAuthenticated } = useAuthStore();
  const { message } = App.useApp();
  const { settings: siteSettings } = useSettingsStore();

  useEffect(() => {
    document.title = `Shop | ${siteSettings?.organizationName || 'Changemaker'}`;
  }, [siteSettings?.organizationName]);

  useEffect(() => {
    const params: Record<string, string> = {};
    if (typeFilter) params.type = typeFilter;
    axios.get('/api/payments/products', { params })
      .then(({ data }) => setProducts(data))
      .catch(() => message.error('Failed to load products'))
      .finally(() => setLoading(false));
  }, [typeFilter]); // eslint-disable-line react-hooks/exhaustive-deps

  const handlePurchase = async (product: Product) => {
    const email = isAuthenticated && user ? user.email : prompt('Enter your email to purchase:');
    if (!email) return;

    try {
      const { data } = await axios.post('/api/payments/purchase', {
        productId: product.id,
        buyerEmail: email,
        buyerName: user?.name || undefined,
      });
      if (data.url) {
        window.location.href = data.url;
      }
    } catch (err: unknown) {
      const msg = (err as { response?: { data?: { error?: { message?: string } } } })?.response?.data?.error?.message || 'Failed to start checkout';
      message.error(msg);
    }
  };

  const typeColors: Record<ProductType, string> = {
    DIGITAL: 'blue',
    EVENT: 'green',
    DONATION: 'purple',
  };

  if (loading) return <Spin size="large" style={{ display: 'block', margin: '80px auto' }} />;

  return (
    <div>
      <Title level={2} style={{ textAlign: 'center' }}>Shop</Title>
      <Paragraph style={{ textAlign: 'center', fontSize: 16, opacity: 0.8 }}>
        Reports, toolkits, event tickets, and more
      </Paragraph>

      <Space style={{ marginBottom: 24 }} wrap>
        <Select
          placeholder="Filter by type"
          allowClear
          value={typeFilter}
          onChange={setTypeFilter}
          style={{ width: 200 }}
          options={[
            { value: 'DIGITAL', label: 'Digital Products' },
            { value: 'EVENT', label: 'Events' },
          ]}
        />
      </Space>

      {products.length === 0 ? (
        <Card style={{ textAlign: 'center', padding: 40 }}>
          <Title level={4}>No products available yet</Title>
          <Text type="secondary">Check back soon!</Text>
        </Card>
      ) : (
        <Row gutter={[16, 16]}>
          {products.map((product) => (
            <Col xs={24} sm={12} md={8} key={product.id}>
              <Card
                hoverable
                style={{ height: '100%', display: 'flex', flexDirection: 'column' }}
                cover={product.imageUrl ? (
                  <img
                    src={product.imageUrl}
                    alt={product.title}
                    style={{ height: 200, objectFit: 'cover' }}
                  />
                ) : undefined}
              >
                <Tag color={typeColors[product.type]} style={{ marginBottom: 8 }}>{product.type}</Tag>
                <Title level={4} style={{ margin: 0 }}>{product.title}</Title>
                {product.description && (
                  <Paragraph
                    type="secondary"
                    ellipsis={{ rows: 2 }}
                    style={{ marginTop: 8 }}
                  >
                    {product.description}
                  </Paragraph>
                )}
                <div style={{ marginTop: 'auto', paddingTop: 16 }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                    <Text strong style={{ fontSize: 20 }}>${(product.priceCAD / 100).toFixed(2)}</Text>
                    {product.maxPurchases && product.purchaseCount >= product.maxPurchases ? (
                      <Tag color="red">Sold Out</Tag>
                    ) : (
                      <Button
                        type="primary"
                        icon={<ShoppingCartOutlined />}
                        onClick={() => handlePurchase(product)}
                      >
                        Buy
                      </Button>
                    )}
                  </div>
                </div>
              </Card>
            </Col>
          ))}
        </Row>
      )}
    </div>
  );
}
