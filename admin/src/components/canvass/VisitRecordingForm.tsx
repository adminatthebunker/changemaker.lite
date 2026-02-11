import { useState } from 'react';
import { Button, Input, Space, Typography, message } from 'antd';
import type { VisitOutcome, RecordVisitPayload, CanvassLocation } from '@/types/canvass';
import type { SupportLevel, UserRole } from '@/types/api';
import { VISIT_OUTCOME_LABELS, VISIT_OUTCOME_COLORS } from '@/types/canvass';
import { SUPPORT_LEVEL_LABELS, SUPPORT_LEVEL_COLORS } from '@/types/api';

interface VisitRecordingFormProps {
  location: CanvassLocation;
  sessionId?: string;
  shiftId?: string;
  onRecord: (payload: RecordVisitPayload) => Promise<void>;
  recording: boolean;
  userRole?: UserRole;
}

const outcomeKeys: VisitOutcome[] = [
  'SPOKE_WITH',
  'NOT_HOME',
  'REFUSED',
  'LEFT_LITERATURE',
  'COME_BACK_LATER',
  'MOVED',
  'ALREADY_VOTED',
];

const supportLevelKeys: SupportLevel[] = ['LEVEL_1', 'LEVEL_2', 'LEVEL_3', 'LEVEL_4'];

export default function VisitRecordingForm({
  location,
  sessionId,
  shiftId,
  onRecord,
  recording,
  userRole,
}: VisitRecordingFormProps) {
  const [outcome, setOutcome] = useState<VisitOutcome | null>(null);
  const [supportLevel, setSupportLevel] = useState<SupportLevel | undefined>(undefined);
  const [signRequested, setSignRequested] = useState(false);
  const [signSize, setSignSize] = useState<string | undefined>(undefined);
  const [notes, setNotes] = useState('');

  const showDetailFields = userRole !== 'TEMP';

  const handleSubmit = async () => {
    if (!outcome) {
      message.warning('Select an outcome');
      return;
    }

    await onRecord({
      locationId: location.id,
      outcome,
      supportLevel,
      signRequested,
      signSize,
      notes: notes || undefined,
      sessionId,
      shiftId,
    });

    // Reset form
    setOutcome(null);
    setSupportLevel(undefined);
    setSignRequested(false);
    setSignSize(undefined);
    setNotes('');
  };

  return (
    <div style={{ padding: '0 4px' }}>
      <Typography.Text strong style={{ fontSize: 15, display: 'block', marginBottom: 8 }}>
        {location.address || 'Unknown Address'}
        {location.unitNumber && ` #${location.unitNumber}`}
      </Typography.Text>

      {location.firstName && (
        <Typography.Text type="secondary" style={{ display: 'block', marginBottom: 12 }}>
          {location.firstName} {location.lastName}
        </Typography.Text>
      )}

      <Typography.Text strong style={{ display: 'block', marginBottom: 6, fontSize: 13 }}>
        Outcome
      </Typography.Text>
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, marginBottom: 12 }}>
        {outcomeKeys.map((key) => {
          const color = VISIT_OUTCOME_COLORS[key];
          const selected = outcome === key;
          return (
            <Button
              key={key}
              size="middle"
              type={selected ? 'primary' : 'default'}
              style={{
                borderColor: color,
                background: selected ? color : 'transparent',
                color: selected ? '#fff' : color,
                fontSize: 12,
              }}
              onClick={() => setOutcome(key)}
            >
              {VISIT_OUTCOME_LABELS[key]}
            </Button>
          );
        })}
      </div>

      {showDetailFields && outcome === 'SPOKE_WITH' && (
        <>
          <Typography.Text strong style={{ display: 'block', marginBottom: 6, fontSize: 13 }}>
            Support Level
          </Typography.Text>
          <Space style={{ marginBottom: 12 }}>
            {supportLevelKeys.map((key) => (
              <Button
                key={key}
                shape="circle"
                size="large"
                type={supportLevel === key ? 'primary' : 'default'}
                style={{
                  width: 44,
                  height: 44,
                  background: supportLevel === key ? SUPPORT_LEVEL_COLORS[key] : undefined,
                  borderColor: SUPPORT_LEVEL_COLORS[key],
                  color: supportLevel === key ? '#fff' : SUPPORT_LEVEL_COLORS[key],
                  fontWeight: 700,
                }}
                onClick={() => setSupportLevel(supportLevel === key ? undefined : key)}
              >
                {key.replace('LEVEL_', '')}
              </Button>
            ))}
          </Space>
          <div style={{ marginBottom: 4 }}>
            {supportLevel && (
              <Typography.Text type="secondary" style={{ fontSize: 12 }}>
                {SUPPORT_LEVEL_LABELS[supportLevel]}
              </Typography.Text>
            )}
          </div>

          <Typography.Text strong style={{ display: 'block', marginBottom: 6, fontSize: 13 }}>
            Sign
          </Typography.Text>
          <Space style={{ marginBottom: 12 }}>
            <Button
              type={signRequested ? 'primary' : 'default'}
              onClick={() => { setSignRequested(!signRequested); if (signRequested) setSignSize(undefined); }}
            >
              {signRequested ? 'Yes' : 'No Sign'}
            </Button>
            {signRequested && (
              <>
                {['Regular', 'Large', 'Unsure'].map((size) => (
                  <Button
                    key={size}
                    type={signSize === size ? 'primary' : 'default'}
                    onClick={() => setSignSize(size)}
                    size="small"
                  >
                    {size}
                  </Button>
                ))}
              </>
            )}
          </Space>
        </>
      )}

      {showDetailFields && (
        <>
          <Typography.Text strong style={{ display: 'block', marginBottom: 6, fontSize: 13 }}>
            Notes
          </Typography.Text>
          <Input.TextArea
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            rows={2}
            placeholder="Optional notes..."
            style={{ marginBottom: 12 }}
          />
        </>
      )}

      <Button
        type="primary"
        block
        size="large"
        onClick={handleSubmit}
        loading={recording}
        disabled={!outcome}
      >
        Record Visit
      </Button>
    </div>
  );
}
