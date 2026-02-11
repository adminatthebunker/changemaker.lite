import { useState, useEffect } from 'react';
import { Link } from 'react-router-dom';
import {
  Typography,
  Card,
  Tag,
  Row,
  Col,
  Spin,
  Empty,
  Statistic,
  Result,
  Button,
  Input,
  Avatar,
  Space,
  Divider,
  Grid,
  Tooltip,
  message,
  theme,
} from 'antd';
import {
  MailOutlined,
  MessageOutlined,
  StarFilled,
  SearchOutlined,
  UserOutlined,
  PhoneOutlined,
  GlobalOutlined,
  ArrowRightOutlined,
  CopyOutlined,
} from '@ant-design/icons';
import axios from 'axios';
import { useSettingsStore } from '@/stores/settings.store';
import type { Campaign, GovernmentLevel, Representative, RepresentativeLookupResponse } from '@/types/api';
import { GOVERNMENT_LEVEL_COLORS, GOVERNMENT_LEVEL_LABELS } from '@/types/api';
import { groupRepsByLevel, GOVERNMENT_LEVEL_DISPLAY_COLORS } from '@/utils/representatives';

const { Title, Text, Paragraph } = Typography;

export default function CampaignsListPage() {
  const [campaigns, setCampaigns] = useState<Campaign[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(false);
  const { token } = theme.useToken();
  const screens = Grid.useBreakpoint();
  const isMobile = !screens.md;
  const { settings: siteSettings } = useSettingsStore();

  // Rep lookup state
  const [postalCode, setPostalCode] = useState('');
  const [lookupLoading, setLookupLoading] = useState(false);
  const [representatives, setRepresentatives] = useState<Representative[] | null>(null);
  const [lookupLocation, setLookupLocation] = useState<{ city: string | null; province: string | null } | null>(null);

  useEffect(() => {
    fetchCampaigns();
  }, []);

  const fetchCampaigns = async () => {
    setLoading(true);
    setError(false);
    try {
      const { data } = await axios.get<Campaign[]>('/api/campaigns/public');
      setCampaigns(data);
    } catch {
      setError(true);
    } finally {
      setLoading(false);
    }
  };

  const handleLookup = async () => {
    if (!postalCode.trim()) {
      message.warning('Please enter your postal code');
      return;
    }
    setLookupLoading(true);
    try {
      const code = postalCode.replace(/\s/g, '').toUpperCase();
      const { data } = await axios.get<RepresentativeLookupResponse>(
        `/api/representatives/by-postal/${code}`
      );
      setRepresentatives(data.representatives);
      setLookupLocation(data.location);
    } catch {
      message.error('Could not look up representatives for this postal code');
    } finally {
      setLookupLoading(false);
    }
  };

  if (loading) {
    return (
      <div style={{ textAlign: 'center', padding: 80 }}>
        <Spin size="large" />
      </div>
    );
  }

  if (error) {
    return (
      <Result
        status="500"
        title="Failed to Load Campaigns"
        subTitle="There was an error loading campaigns. Please try again later."
        extra={
          <Button type="primary" onClick={fetchCampaigns}>
            Retry
          </Button>
        }
      />
    );
  }

  const featured = campaigns.filter(c => c.highlightCampaign);
  const nonFeatured = campaigns.filter(c => !c.highlightCampaign);

  // Group representatives by government level
  const repsByLevel = representatives ? groupRepsByLevel(representatives) : null;
  const locationText = lookupLocation
    ? [lookupLocation.city, lookupLocation.province].filter(Boolean).join(', ')
    : '';

  return (
    <div>
      {/* Hero Banner */}
      <div
        style={{
          textAlign: 'center',
          padding: isMobile ? '36px 16px 32px' : '48px 24px 40px',
          marginBottom: 32,
          background: siteSettings?.publicHeaderGradient ?? 'linear-gradient(135deg, #005a9c 0%, #007acc 50%, #0099ff 100%)',
          borderRadius: 12,
          position: 'relative',
          overflow: 'hidden',
        }}
      >
        <Title level={2} style={{ color: '#fff', margin: 0, fontSize: isMobile ? 26 : 32, textShadow: '0 2px 4px rgba(0,0,0,0.2)' }}>
          {siteSettings?.organizationName ?? 'Changemaker Lite'}
        </Title>
        <Paragraph style={{ color: 'rgba(255,255,255,0.85)', fontSize: isMobile ? 14 : 16, margin: '12px 0 0' }}>
          Connect with your elected representatives across all levels of government
        </Paragraph>
      </div>

      {/* Find Your Representatives Section */}
      <div style={{ marginBottom: 32 }}>
        <Title level={3} style={{ color: '#fff', textAlign: 'center', marginBottom: 16 }}>
          Find Your Representatives
        </Title>
        <Card
          style={{
            background: 'rgba(27, 40, 56, 0.8)',
            border: '1px solid rgba(255,255,255,0.1)',
            borderRadius: 12,
            maxWidth: 600,
            margin: '0 auto',
          }}
        >
          <Text style={{ color: 'rgba(255,255,255,0.7)', display: 'block', textAlign: 'center', marginBottom: 12 }}>
            Enter your postal code:
          </Text>
          <div style={{ display: 'flex', gap: 12 }}>
            <Input
              placeholder="e.g. T5K 2M5"
              value={postalCode}
              onChange={(e) => setPostalCode(e.target.value)}
              onPressEnter={handleLookup}
              size="large"
              style={{ textTransform: 'uppercase', flex: 1 }}
              disabled={lookupLoading}
              prefix={lookupLoading ? <Spin size="small" /> : undefined}
            />
            <Button
              type="primary"
              size="large"
              icon={<SearchOutlined />}
              onClick={handleLookup}
              loading={lookupLoading}
              style={{ background: '#005a9c' }}
            >
              Search
            </Button>
          </div>
        </Card>

        {/* Representative Results */}
        {repsByLevel && (
          <div style={{ marginTop: 24 }}>
            {locationText && (
              <Text style={{ color: 'rgba(255,255,255,0.55)', display: 'block', textAlign: 'center', marginBottom: 16 }}>
                Showing representatives for {locationText}
              </Text>
            )}
            {representatives!.length === 0 ? (
              <Result
                status="info"
                title="No Representatives Found"
                subTitle="No representatives were found for this postal code."
              />
            ) : (
              Object.entries(repsByLevel).map(([level, reps]) => (
                <div key={level} style={{ marginBottom: 24 }}>
                  <Title level={4} style={{ color: GOVERNMENT_LEVEL_DISPLAY_COLORS[level] || '#94a3b8', marginBottom: 12 }}>
                    {GOVERNMENT_LEVEL_LABELS[level as GovernmentLevel] || level} Representatives
                  </Title>
                  <Space direction="vertical" size={16} style={{ width: '100%' }}>
                    {reps.map((rep, idx) => (
                      <Card
                        key={rep.id || idx}
                        style={{
                          background: '#1b2838',
                          border: '1px solid rgba(255,255,255,0.08)',
                          borderRadius: 10,
                        }}
                      >
                        <div style={{ display: 'flex', gap: 16, flexDirection: isMobile ? 'column' : 'row' }}>
                          <Avatar src={rep.photoUrl} icon={!rep.photoUrl ? <UserOutlined /> : undefined} size={isMobile ? 64 : 80} />
                          <div style={{ flex: 1 }}>
                            <Text strong style={{ color: token.colorPrimary, fontSize: 17 }}>
                              {rep.name || 'Unknown'}
                            </Text>
                            <div style={{ marginTop: 4 }}>
                              {rep.electedOffice && (
                                <div><Text style={{ color: 'rgba(255,255,255,0.7)' }}><Text strong style={{ color: 'rgba(255,255,255,0.85)' }}>Office:</Text> {rep.electedOffice}</Text></div>
                              )}
                              {rep.districtName && (
                                <div><Text style={{ color: 'rgba(255,255,255,0.7)' }}><Text strong style={{ color: 'rgba(255,255,255,0.85)' }}>District:</Text> {rep.districtName}</Text></div>
                              )}
                              {rep.partyName && (
                                <div><Text style={{ color: 'rgba(255,255,255,0.7)' }}><Text strong style={{ color: 'rgba(255,255,255,0.85)' }}>Party:</Text> {rep.partyName}</Text></div>
                              )}
                              {rep.email && (
                                <div><Text style={{ color: 'rgba(255,255,255,0.7)' }}><Text strong style={{ color: 'rgba(255,255,255,0.85)' }}>Email:</Text> {rep.email}</Text></div>
                              )}
                              {rep.offices?.map((office, oi) => (
                                office.tel && (
                                  <div key={oi}><Text style={{ color: 'rgba(255,255,255,0.7)' }}><Text strong style={{ color: 'rgba(255,255,255,0.85)' }}>Phone:</Text> {office.tel}{office.type ? ` (${office.type})` : ''}</Text></div>
                                )
                              ))}
                            </div>

                            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginTop: 12 }}>
                              {rep.email && (
                                <Button
                                  type="primary"
                                  size="small"
                                  icon={<MailOutlined />}
                                  onClick={() => window.open(`mailto:${rep.email}`, '_blank')}
                                  style={{ background: '#005a9c' }}
                                >
                                  Send Email
                                </Button>
                              )}
                              {rep.offices?.some(o => o.tel) && (
                                <Button
                                  size="small"
                                  icon={<PhoneOutlined />}
                                  style={{ background: '#16a34a', border: 'none', color: '#fff' }}
                                  onClick={() => {
                                    const phone = rep.offices?.find(o => o.tel)?.tel;
                                    if (phone) window.open(`tel:${phone.replace(/\s/g, '')}`, '_blank');
                                  }}
                                >
                                  Call
                                </Button>
                              )}
                              {rep.url && (
                                <Button
                                  size="small"
                                  icon={<GlobalOutlined />}
                                  onClick={() => window.open(rep.url!, '_blank')}
                                >
                                  View Profile
                                </Button>
                              )}
                            </div>

                            {rep.offices && rep.offices.length > 0 && (
                              <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginTop: 8 }}>
                                {rep.offices.map((office, oi) => (
                                  office.postal && (
                                    <Tag key={oi} color="processing" style={{ fontSize: 11 }}>
                                      {office.type || 'Office'}: {office.postal}
                                    </Tag>
                                  )
                                ))}
                              </div>
                            )}
                          </div>
                        </div>
                      </Card>
                    ))}
                  </Space>
                </div>
              ))
            )}
          </div>
        )}
      </div>

      <Divider style={{ borderColor: 'rgba(255,255,255,0.08)' }} />

      {/* Featured Campaign */}
      {featured.map((campaign) => (
        <div key={campaign.id} style={{ marginBottom: 24 }}>
          <Link to={`/campaign/${campaign.slug}`} style={{ display: 'block' }}>
            <Card
              hoverable
              style={{
                background: 'linear-gradient(135deg, #1b2838 0%, #1a3a5c 100%)',
                border: '1px solid rgba(255,215,0,0.3)',
                borderRadius: 12,
                overflow: 'hidden',
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 8 }}>
                <StarFilled style={{ color: '#ffd700', fontSize: 16 }} />
                <Tag color="gold" style={{ margin: 0, fontWeight: 600, fontSize: 11 }}>FEATURED</Tag>
              </div>
              <Title level={3} style={{ color: '#fff', margin: '4px 0 8px' }}>{campaign.title}</Title>
              {campaign.description && (
                <Paragraph style={{ color: 'rgba(255,255,255,0.7)', margin: '0 0 12px' }} ellipsis={{ rows: 2 }}>
                  {campaign.description}
                </Paragraph>
              )}
              <div style={{ display: 'flex', gap: 24, flexWrap: 'wrap', alignItems: 'center' }}>
                {campaign.showEmailCount && (
                  <Statistic
                    value={campaign._count.emails}
                    suffix="emails sent"
                    valueStyle={{ color: token.colorPrimary, fontSize: 18, fontWeight: 700 }}
                  />
                )}
                {campaign.showResponseWall && campaign._count.responses > 0 && (
                  <Statistic
                    value={campaign._count.responses}
                    suffix="responses"
                    valueStyle={{ color: token.colorSuccess, fontSize: 18, fontWeight: 700 }}
                  />
                )}
                {campaign.targetGovernmentLevels.map((l: GovernmentLevel) => (
                  <Tag key={l} color={GOVERNMENT_LEVEL_COLORS[l]}>{GOVERNMENT_LEVEL_LABELS[l]}</Tag>
                ))}
              </div>
            </Card>
          </Link>
          <ShareButtons campaign={campaign} />
        </div>
      ))}

      {/* Campaigns Grid */}
      <Title level={3} style={{ color: 'rgba(255,255,255,0.85)', textAlign: 'center', marginBottom: 8 }}>
        Active Campaigns
      </Title>
      <Paragraph style={{ color: 'rgba(255,255,255,0.55)', textAlign: 'center', marginBottom: 24 }}>
        Join ongoing campaigns to make your voice heard on important issues
      </Paragraph>

      {campaigns.length === 0 ? (
        <Empty
          description={<Text style={{ color: 'rgba(255,255,255,0.45)' }}>No active campaigns</Text>}
          style={{ padding: 60 }}
        />
      ) : nonFeatured.length === 0 ? (
        <Empty
          description={<Text style={{ color: 'rgba(255,255,255,0.45)' }}>Check out the featured campaign above</Text>}
          style={{ padding: 60 }}
        />
      ) : (
        <Row gutter={[20, 20]}>
          {nonFeatured.map((campaign) => (
            <Col xs={24} sm={12} lg={8} key={campaign.id}>
              <div style={{ height: '100%', display: 'flex', flexDirection: 'column' }}>
                <Card
                  style={{
                    flex: 1,
                    background: '#1b2838',
                    border: '1px solid rgba(255,255,255,0.08)',
                    borderRadius: 10,
                    overflow: 'hidden',
                  }}
                  styles={{ body: { padding: 0, display: 'flex', flexDirection: 'column', height: '100%' } }}
                >
                  <Link to={`/campaign/${campaign.slug}`} style={{ display: 'block', flex: 1, padding: 20 }}>
                    {campaign.coverPhoto ? (
                      <div
                        style={{
                          height: 140,
                          margin: '-20px -20px 16px -20px',
                          backgroundImage: `url(${campaign.coverPhoto})`,
                          backgroundSize: 'cover',
                          backgroundPosition: 'center',
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'center',
                        }}
                      >
                        <Title level={4} style={{ color: '#fff', margin: 0, textShadow: '0 2px 8px rgba(0,0,0,0.6)', textAlign: 'center', padding: '0 16px' }} ellipsis={{ rows: 2 }}>
                          {campaign.title}
                        </Title>
                      </div>
                    ) : (
                      <div
                        style={{
                          height: 140,
                          margin: '-20px -20px 16px -20px',
                          background: 'linear-gradient(135deg, #1a3a5c 0%, #1b2838 100%)',
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'center',
                        }}
                      >
                        <Title level={4} style={{ color: '#fff', margin: 0, textAlign: 'center', padding: '0 16px' }} ellipsis={{ rows: 2 }}>
                          {campaign.title}
                        </Title>
                      </div>
                    )}
                    {campaign.description && (
                      <Paragraph
                        style={{ color: 'rgba(255,255,255,0.55)', fontSize: 13, margin: '0 0 12px' }}
                        ellipsis={{ rows: 2 }}
                      >
                        {campaign.description}
                      </Paragraph>
                    )}
                    <div style={{ marginBottom: 8 }}>
                      {campaign.targetGovernmentLevels.map((l: GovernmentLevel) => (
                        <Tag key={l} color={GOVERNMENT_LEVEL_COLORS[l]} style={{ fontSize: 11 }}>
                          {GOVERNMENT_LEVEL_LABELS[l]}
                        </Tag>
                      ))}
                    </div>
                    <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap', alignItems: 'center' }}>
                      {campaign.showEmailCount && (
                        <span style={{ color: token.colorPrimary, fontSize: 13 }}>
                          <MailOutlined style={{ marginRight: 4 }} />
                          {campaign._count.emails} emails sent
                        </span>
                      )}
                      {campaign.showResponseWall && (
                        <span style={{ color: token.colorSuccess, fontSize: 13 }}>
                          <MessageOutlined style={{ marginRight: 4 }} />
                          {campaign._count.responses} responses
                        </span>
                      )}
                    </div>
                  </Link>
                  <div style={{ borderTop: '1px solid rgba(255,255,255,0.06)', padding: '8px 20px' }}>
                    <ShareButtons campaign={campaign} compact />
                    <Link to={`/campaign/${campaign.slug}`} style={{ display: 'block', marginTop: 4 }}>
                      <Button type="link" style={{ padding: 0, color: token.colorPrimary, fontSize: 13 }}>
                        Learn More & Participate <ArrowRightOutlined />
                      </Button>
                    </Link>
                  </div>
                </Card>
              </div>
            </Col>
          ))}
        </Row>
      )}
    </div>
  );
}

// --- Share Buttons Component ---

function ShareButtons({ campaign, compact }: { campaign: Campaign; compact?: boolean }) {
  const url = `${window.location.origin}/campaign/${campaign.slug}`;
  const text = `${campaign.title} - Take action now!`;

  const shareLinks = [
    {
      label: 'Share on X',
      shortLabel: 'X',
      icon: <span style={{ fontWeight: 700, fontSize: compact ? 12 : 14 }}>&#x1D54F;</span>,
      href: `https://twitter.com/intent/tweet?url=${encodeURIComponent(url)}&text=${encodeURIComponent(text)}`,
    },
    {
      label: 'Share on Facebook',
      shortLabel: 'Facebook',
      icon: <span style={{ fontWeight: 700, fontSize: compact ? 12 : 14 }}>f</span>,
      href: `https://www.facebook.com/sharer/sharer.php?u=${encodeURIComponent(url)}`,
    },
    {
      label: 'Share on LinkedIn',
      shortLabel: 'LinkedIn',
      icon: <span style={{ fontWeight: 700, fontSize: compact ? 11 : 13 }}>in</span>,
      href: `https://www.linkedin.com/sharing/share-offsite/?url=${encodeURIComponent(url)}`,
    },
    {
      label: 'Share on Reddit',
      shortLabel: 'Reddit',
      icon: <span style={{ fontWeight: 700, fontSize: compact ? 12 : 14 }}>r/</span>,
      href: `https://reddit.com/submit?url=${encodeURIComponent(url)}&title=${encodeURIComponent(campaign.title)}`,
    },
    {
      label: 'Share via Email',
      shortLabel: 'Email',
      icon: <MailOutlined style={{ fontSize: compact ? 12 : 14 }} />,
      href: `mailto:?subject=${encodeURIComponent(campaign.title)}&body=${encodeURIComponent(`Check out this campaign: ${url}`)}`,
    },
  ];

  const handleCopy = () => {
    navigator.clipboard.writeText(url);
    message.success('Link copied!');
  };

  const size = compact ? 30 : 34;
  const btnStyle: React.CSSProperties = {
    width: size,
    height: size,
    minWidth: size,
    padding: 0,
    display: 'inline-flex',
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: '50%',
    border: '1px solid rgba(255,255,255,0.15)',
    background: 'transparent',
    color: 'rgba(255,255,255,0.6)',
    cursor: 'pointer',
    transition: 'all 0.2s',
  };

  return (
    <div style={{ display: 'flex', alignItems: 'center', gap: compact ? 6 : 8, marginTop: compact ? 0 : 8, flexWrap: 'wrap' }}>
      <Text style={{ color: 'rgba(255,255,255,0.45)', fontSize: compact ? 12 : 13 }}>Share:</Text>
      {shareLinks.map((link) => (
        <Tooltip key={link.shortLabel} title={link.shortLabel}>
          <a
            href={link.href}
            target="_blank"
            rel="noopener noreferrer"
            style={btnStyle}
            onClick={(e) => e.stopPropagation()}
            aria-label={link.label}
          >
            {link.icon}
          </a>
        </Tooltip>
      ))}
      <Tooltip title="Copy Link">
        <button
          onClick={(e) => { e.stopPropagation(); e.preventDefault(); handleCopy(); }}
          onKeyDown={(e) => {
            if (e.key === 'Enter' || e.key === ' ') {
              e.preventDefault();
              e.stopPropagation();
              handleCopy();
            }
          }}
          style={btnStyle}
          aria-label="Copy link to campaign"
        >
          <CopyOutlined style={{ fontSize: compact ? 12 : 14 }} />
        </button>
      </Tooltip>
    </div>
  );
}
