import { useState, useEffect, useRef, useCallback } from 'react';
import {
  Steps,
  Button,
  Space,
  Card,
  Checkbox,
  Select,
  Slider,
  InputNumber,
  Statistic,
  Alert,
  Progress,
  Tag,
  Row,
  Col,
  Typography,
  Spin,
  Result,
} from 'antd';
import {
  GlobalOutlined,
  DatabaseOutlined,
  CompassOutlined,
  CheckCircleOutlined,
  CloseCircleOutlined,
  LoadingOutlined,
  MinusCircleOutlined,
} from '@ant-design/icons';
import { api } from '@/lib/api';
import type {
  Cut,
  MapSettings,
  AreaImportPreviewResult,
  AreaImportProgress,
  AreaImportSourceStatus,
} from '@/types/api';

const { Text, Title } = Typography;

interface AreaImportWizardProps {
  cuts: Cut[];
  onComplete?: () => void;
}

const SOURCE_STATUS_ICONS: Record<AreaImportSourceStatus, React.ReactNode> = {
  pending: <MinusCircleOutlined style={{ color: '#8c8c8c' }} />,
  running: <LoadingOutlined style={{ color: '#1890ff' }} spin />,
  complete: <CheckCircleOutlined style={{ color: '#52c41a' }} />,
  failed: <CloseCircleOutlined style={{ color: '#ff4d4f' }} />,
  skipped: <MinusCircleOutlined style={{ color: '#d9d9d9' }} />,
};

export default function AreaImportWizard({ cuts, onComplete }: AreaImportWizardProps) {
  const [currentStep, setCurrentStep] = useState(0);

  // Step 0: Define area
  const [areaType, setAreaType] = useState<'cut' | 'viewport'>('cut');
  const [selectedCutId, setSelectedCutId] = useState<string | undefined>();
  const [mapSettings, setMapSettings] = useState<MapSettings | null>(null);
  const [mapSettingsLoading, setMapSettingsLoading] = useState(false);

  // Step 1: Sources
  const [osmEnabled, setOsmEnabled] = useState(true);
  const [narEnabled, setNarEnabled] = useState(true);
  const [narResidentialOnly, setNarResidentialOnly] = useState(true);
  const [rgEnabled, setRgEnabled] = useState(false);
  const [rgSpacing, setRgSpacing] = useState(100);
  const [rgMaxPoints, setRgMaxPoints] = useState(500);

  // Step 2: Preview
  const [preview, setPreview] = useState<AreaImportPreviewResult | null>(null);
  const [previewLoading, setPreviewLoading] = useState(false);
  const [previewError, setPreviewError] = useState<string | null>(null);

  // Step 3: Progress
  const [progress, setProgress] = useState<AreaImportProgress | null>(null);
  const [importing, setImporting] = useState(false);
  const pollRef = useRef<ReturnType<typeof setInterval>>(undefined);

  // Load map settings for viewport mode
  useEffect(() => {
    if (areaType === 'viewport' && !mapSettings) {
      setMapSettingsLoading(true);
      api.get('/map/settings')
        .then(({ data }) => setMapSettings(data))
        .catch(() => {})
        .finally(() => setMapSettingsLoading(false));
    }
  }, [areaType, mapSettings]);

  // Cleanup polling on unmount
  useEffect(() => {
    return () => {
      if (pollRef.current) clearInterval(pollRef.current);
    };
  }, []);

  const buildRequestBody = useCallback(() => {
    const sources: Record<string, unknown> = {
      osm: osmEnabled,
      nar: narEnabled ? { residentialOnly: narResidentialOnly } : false,
      reverseGeocode: rgEnabled ? { gridSpacingMeters: rgSpacing, maxPoints: rgMaxPoints } : false,
    };

    const body: Record<string, unknown> = { sources };

    if (areaType === 'cut') {
      body.areaType = 'cut';
      body.cutId = selectedCutId;
    } else {
      body.areaType = 'viewport';
      body.center = {
        lat: mapSettings?.latitude ? Number(mapSettings.latitude) : 53.5,
        lng: mapSettings?.longitude ? Number(mapSettings.longitude) : -113.5,
      };
      body.zoom = mapSettings?.zoom ?? 13;
    }

    return body;
  }, [areaType, selectedCutId, mapSettings, osmEnabled, narEnabled, narResidentialOnly, rgEnabled, rgSpacing, rgMaxPoints]);

  const fetchPreview = async () => {
    setPreviewLoading(true);
    setPreviewError(null);
    try {
      const { data } = await api.post('/map/area-import/preview', buildRequestBody());
      setPreview(data);
    } catch (err: any) {
      setPreviewError(err?.response?.data?.error?.message || err.message || 'Preview failed');
    } finally {
      setPreviewLoading(false);
    }
  };

  const startImport = async () => {
    setImporting(true);
    try {
      const body = { ...buildRequestBody(), deduplicateRadius: 5, batchSize: 1000 };
      const { data } = await api.post('/map/area-import', body);
      const currentImportId = data.importId;
      setCurrentStep(3);

      // Start polling
      pollRef.current = setInterval(async () => {
        try {
          const { data: prog } = await api.get(`/map/area-import/status/${currentImportId}`);
          setProgress(prog);
          if (prog.status === 'complete' || prog.status === 'failed') {
            if (pollRef.current) clearInterval(pollRef.current);
          }
        } catch {
          // Ignore polling errors
        }
      }, 2000);
    } catch (err: any) {
      setPreviewError(err?.response?.data?.error?.message || 'Failed to start import');
      setImporting(false);
    }
  };

  const canProceedStep0 = areaType === 'cut' ? !!selectedCutId : (!!mapSettings?.latitude && !!mapSettings?.longitude);
  const canProceedStep1 = osmEnabled || narEnabled || rgEnabled;

  const steps = [
    {
      title: 'Define Area',
      content: (
        <div>
          <div style={{ marginBottom: 16 }}>
            <Text strong>Area Source:</Text>
            <Select
              value={areaType}
              onChange={(val) => setAreaType(val)}
              style={{ width: 200, marginLeft: 12 }}
              options={[
                { value: 'cut', label: 'From Cut Boundary' },
                { value: 'viewport', label: 'From Map Settings' },
              ]}
            />
          </div>

          {areaType === 'cut' && (
            <div>
              <Text type="secondary" style={{ display: 'block', marginBottom: 8 }}>
                Select a cut polygon to define the import area.
              </Text>
              <Select
                placeholder="Select a cut..."
                value={selectedCutId}
                onChange={setSelectedCutId}
                style={{ width: '100%' }}
                showSearch
                optionFilterProp="label"
                options={cuts.map((c) => ({ value: c.id, label: c.name }))}
              />
            </div>
          )}

          {areaType === 'viewport' && (
            <div>
              {mapSettingsLoading ? (
                <Spin size="small" />
              ) : mapSettings?.latitude && mapSettings?.longitude ? (
                <Card size="small">
                  <Row gutter={16}>
                    <Col span={8}>
                      <Statistic title="Center Lat" value={Number(mapSettings.latitude).toFixed(4)} valueStyle={{ fontSize: 16 }} />
                    </Col>
                    <Col span={8}>
                      <Statistic title="Center Lng" value={Number(mapSettings.longitude).toFixed(4)} valueStyle={{ fontSize: 16 }} />
                    </Col>
                    <Col span={8}>
                      <Statistic title="Zoom" value={mapSettings.zoom ?? 13} valueStyle={{ fontSize: 16 }} />
                    </Col>
                  </Row>
                  <Text type="secondary" style={{ fontSize: 12, marginTop: 8, display: 'block' }}>
                    A bounding box will be derived from the map center and zoom level.
                  </Text>
                </Card>
              ) : (
                <Alert
                  message="Map settings not configured"
                  description="Please set a center and zoom level in Map Settings first."
                  type="warning"
                  showIcon
                />
              )}
            </div>
          )}
        </div>
      ),
    },
    {
      title: 'Sources',
      content: (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
          <Card
            size="small"
            style={{ borderColor: osmEnabled ? '#1890ff' : undefined, cursor: 'pointer' }}
            onClick={() => setOsmEnabled(!osmEnabled)}
          >
            <Checkbox checked={osmEnabled} onChange={(e) => { e.stopPropagation(); setOsmEnabled(e.target.checked); }}>
              <Space>
                <GlobalOutlined />
                <Text strong>OpenStreetMap (Overpass API)</Text>
              </Space>
            </Checkbox>
            <Text type="secondary" style={{ display: 'block', marginLeft: 24, fontSize: 12 }}>
              Fetches address nodes and building footprints from OSM. Best for urban areas with good community mapping.
            </Text>
          </Card>

          <Card
            size="small"
            style={{ borderColor: narEnabled ? '#1890ff' : undefined, cursor: 'pointer' }}
            onClick={() => setNarEnabled(!narEnabled)}
          >
            <Checkbox checked={narEnabled} onChange={(e) => { e.stopPropagation(); setNarEnabled(e.target.checked); }}>
              <Space>
                <DatabaseOutlined />
                <Text strong>NAR (National Address Register)</Text>
              </Space>
            </Checkbox>
            <Text type="secondary" style={{ display: 'block', marginLeft: 24, fontSize: 12 }}>
              Official Canadian address data. Requires NAR files on server. Highest priority for deduplication.
            </Text>
            {narEnabled && (
              <div style={{ marginLeft: 24, marginTop: 8 }} onClick={(e) => e.stopPropagation()}>
                <Checkbox checked={narResidentialOnly} onChange={(e) => setNarResidentialOnly(e.target.checked)}>
                  Residential only
                </Checkbox>
              </div>
            )}
          </Card>

          <Card
            size="small"
            style={{ borderColor: rgEnabled ? '#1890ff' : undefined, cursor: 'pointer' }}
            onClick={() => setRgEnabled(!rgEnabled)}
          >
            <Checkbox checked={rgEnabled} onChange={(e) => { e.stopPropagation(); setRgEnabled(e.target.checked); }}>
              <Space>
                <CompassOutlined />
                <Text strong>Reverse Geocode Grid</Text>
              </Space>
            </Checkbox>
            <Text type="secondary" style={{ display: 'block', marginLeft: 24, fontSize: 12 }}>
              Lays a grid of points and reverse geocodes each one. Slow but fills gaps not covered by other sources. Low confidence (40).
            </Text>
            {rgEnabled && (
              <div style={{ marginLeft: 24, marginTop: 8 }} onClick={(e) => e.stopPropagation()}>
                <Space direction="vertical" style={{ width: '100%' }}>
                  <div>
                    <Text style={{ fontSize: 12 }}>Grid spacing (meters):</Text>
                    <Slider min={20} max={500} step={10} value={rgSpacing} onChange={setRgSpacing} />
                  </div>
                  <div>
                    <Text style={{ fontSize: 12 }}>Max points: </Text>
                    <InputNumber min={10} max={2000} value={rgMaxPoints} onChange={(v) => v && setRgMaxPoints(v)} size="small" />
                  </div>
                </Space>
              </div>
            )}
          </Card>

          {!canProceedStep1 && (
            <Alert message="Select at least one source to continue." type="info" showIcon />
          )}
        </div>
      ),
    },
    {
      title: 'Preview',
      content: (
        <div>
          {previewLoading && (
            <div style={{ textAlign: 'center', padding: 24 }}>
              <Spin size="large" />
              <div style={{ marginTop: 12 }}>
                <Text type="secondary">Estimating import size...</Text>
              </div>
            </div>
          )}

          {previewError && (
            <Alert message="Preview Error" description={previewError} type="error" showIcon style={{ marginBottom: 16 }} />
          )}

          {preview && !previewLoading && (
            <>
              <Row gutter={[16, 16]} style={{ marginBottom: 16 }}>
                <Col span={8}>
                  <Card size="small">
                    <Statistic title="Area" value={preview.areaSqKm.toFixed(2)} suffix="km2" valueStyle={{ fontSize: 16 }} />
                  </Card>
                </Col>
                <Col span={8}>
                  <Card size="small">
                    <Statistic title="Existing Locations" value={preview.existingLocations} valueStyle={{ fontSize: 16 }} />
                  </Card>
                </Col>
                <Col span={8}>
                  <Card size="small">
                    <Statistic
                      title="Est. Total"
                      value={
                        (preview.estimates.osm >= 0 ? preview.estimates.osm : 0) +
                        preview.estimates.nar +
                        preview.estimates.reverseGeocode
                      }
                      valueStyle={{ fontSize: 16 }}
                    />
                  </Card>
                </Col>
              </Row>

              <Card size="small" title="Estimated Candidates by Source" style={{ marginBottom: 16 }}>
                <Row gutter={16}>
                  {osmEnabled && (
                    <Col span={8}>
                      <Statistic
                        title={<Space><GlobalOutlined /> OSM</Space>}
                        value={preview.estimates.osm >= 0 ? preview.estimates.osm : '?'}
                        valueStyle={{ fontSize: 16 }}
                      />
                    </Col>
                  )}
                  {narEnabled && (
                    <Col span={8}>
                      <Statistic
                        title={<Space><DatabaseOutlined /> NAR</Space>}
                        value={preview.estimates.nar}
                        suffix={preview.narProvincesDetected.length > 0 ? '' : undefined}
                        valueStyle={{ fontSize: 16 }}
                      />
                      {preview.narProvincesDetected.length > 0 && (
                        <Text type="secondary" style={{ fontSize: 11 }}>
                          Provinces: {preview.narProvincesDetected.join(', ')}
                        </Text>
                      )}
                      {preview.narProvincesDetected.length === 0 && (
                        <Text type="warning" style={{ fontSize: 11 }}>No NAR data for this area</Text>
                      )}
                    </Col>
                  )}
                  {rgEnabled && (
                    <Col span={8}>
                      <Statistic
                        title={<Space><CompassOutlined /> Rev. Geocode</Space>}
                        value={preview.estimates.reverseGeocode}
                        suffix="points"
                        valueStyle={{ fontSize: 16 }}
                      />
                    </Col>
                  )}
                </Row>
              </Card>

              {(preview.estimates.osm + preview.estimates.nar + preview.estimates.reverseGeocode) > 10000 && (
                <Alert
                  message="Large Import"
                  description="Estimated candidates exceed 10,000. This may take a while. Consider narrowing the area or disabling reverse geocode."
                  type="warning"
                  showIcon
                  style={{ marginBottom: 16 }}
                />
              )}

              {preview.areaSqKm > 100 && osmEnabled && (
                <Alert
                  message="Large OSM Query"
                  description={`Area is ${preview.areaSqKm.toFixed(0)} km2. Large Overpass queries may be slow or fail. Consider using a private Overpass instance.`}
                  type="warning"
                  showIcon
                  style={{ marginBottom: 16 }}
                />
              )}

              <Button
                type="primary"
                size="large"
                block
                onClick={startImport}
                loading={importing}
              >
                Start Import
              </Button>
            </>
          )}
        </div>
      ),
    },
    {
      title: 'Progress',
      content: (
        <div>
          {progress ? (
            <>
              {progress.status === 'complete' ? (
                <Result
                  status="success"
                  title="Import Complete"
                  subTitle={`${progress.locationsCreated} locations and ${progress.addressesCreated} addresses created`}
                  extra={[
                    <Button key="done" type="primary" onClick={() => onComplete?.()}>
                      Done
                    </Button>,
                  ]}
                />
              ) : progress.status === 'failed' ? (
                <Result
                  status="error"
                  title="Import Failed"
                  subTitle={progress.error || 'An unknown error occurred'}
                  extra={[
                    <Button key="back" onClick={() => { setCurrentStep(2); setImporting(false); }}>
                      Back to Preview
                    </Button>,
                  ]}
                />
              ) : (
                <>
                  <Title level={5} style={{ marginBottom: 16 }}>
                    {progress.status === 'initializing' ? 'Initializing...' :
                     progress.status === 'creating-records' ? 'Creating records...' : 'Running sources...'}
                  </Title>

                  <Card size="small" title="Source Progress" style={{ marginBottom: 16 }}>
                    {(['osm', 'nar', 'reverseGeocode'] as const).map((source) => {
                      const sp = progress.sources[source];
                      const labels = { osm: 'OpenStreetMap', nar: 'NAR', reverseGeocode: 'Reverse Geocode' };
                      return (
                        <div key={source} style={{ marginBottom: 8 }}>
                          <Space>
                            {SOURCE_STATUS_ICONS[sp.status]}
                            <Text strong>{labels[source]}</Text>
                            <Tag>{sp.status}</Tag>
                            {sp.candidatesFound > 0 && (
                              <Text type="secondary">{sp.candidatesFound} found</Text>
                            )}
                          </Space>
                          {sp.message && (
                            <Text type="secondary" style={{ display: 'block', marginLeft: 24, fontSize: 12 }}>
                              {sp.message}
                            </Text>
                          )}
                          {sp.error && (
                            <Text type="danger" style={{ display: 'block', marginLeft: 24, fontSize: 12 }}>
                              {sp.error}
                            </Text>
                          )}
                        </div>
                      );
                    })}
                  </Card>

                  <Row gutter={16}>
                    <Col span={8}>
                      <Statistic title="Locations Created" value={progress.locationsCreated} valueStyle={{ fontSize: 16, color: '#52c41a' }} />
                    </Col>
                    <Col span={8}>
                      <Statistic title="Addresses Created" value={progress.addressesCreated} valueStyle={{ fontSize: 16, color: '#52c41a' }} />
                    </Col>
                    <Col span={8}>
                      <Statistic title="Duplicates Skipped" value={progress.skippedDuplicate} valueStyle={{ fontSize: 16, color: '#faad14' }} />
                    </Col>
                  </Row>

                  {progress.status === 'creating-records' && progress.totalCandidates > 0 && (
                    <Progress
                      percent={Math.round((progress.locationsCreated / progress.totalCandidates) * 100)}
                      style={{ marginTop: 16 }}
                      status="active"
                    />
                  )}
                </>
              )}
            </>
          ) : (
            <div style={{ textAlign: 'center', padding: 24 }}>
              <Spin size="large" />
              <div style={{ marginTop: 12 }}>
                <Text type="secondary">Starting import...</Text>
              </div>
            </div>
          )}
        </div>
      ),
    },
  ];

  const handleNext = () => {
    if (currentStep === 1) {
      // Moving to preview step — fetch preview
      setCurrentStep(2);
      // Fetch preview after state update
      setTimeout(() => fetchPreview(), 0);
    } else {
      setCurrentStep(currentStep + 1);
    }
  };

  return (
    <div>
      <Steps
        current={currentStep}
        size="small"
        style={{ marginBottom: 24 }}
        items={steps.map((s) => ({ title: s.title }))}
      />

      <div style={{ minHeight: 200 }}>
        {steps[currentStep]?.content}
      </div>

      {currentStep < 2 && (
        <div style={{ marginTop: 16, display: 'flex', justifyContent: 'space-between' }}>
          <Button disabled={currentStep === 0} onClick={() => setCurrentStep(currentStep - 1)}>
            Back
          </Button>
          <Button
            type="primary"
            onClick={handleNext}
            disabled={currentStep === 0 ? !canProceedStep0 : !canProceedStep1}
          >
            Next
          </Button>
        </div>
      )}

      {currentStep === 2 && !previewLoading && !preview && !previewError && (
        <div style={{ marginTop: 16, display: 'flex', justifyContent: 'space-between' }}>
          <Button onClick={() => setCurrentStep(1)}>Back</Button>
          <Button type="primary" onClick={fetchPreview}>Load Preview</Button>
        </div>
      )}

      {currentStep === 2 && (preview || previewError) && !importing && (
        <div style={{ marginTop: 16 }}>
          <Button onClick={() => { setCurrentStep(1); setPreview(null); setPreviewError(null); }}>Back</Button>
        </div>
      )}
    </div>
  );
}
