import { Button, Badge } from 'antd';
import {
  AimOutlined,
  NodeIndexOutlined,
  ArrowRightOutlined,
  PlusOutlined,
  FullscreenOutlined,
  FullscreenExitOutlined,
  MenuOutlined,
} from '@ant-design/icons';

interface CanvassBottomToolbarProps {
  visitedCount: number;
  totalCount: number;
  routeVisible: boolean;
  gpsFollowing: boolean;
  onNextDoor: () => void;
  onToggleRoute: () => void;
  onToggleGps: () => void;
  sessionActive?: boolean;
  onAddAtCenter?: () => void;
  fullscreen?: boolean;
  onToggleFullscreen?: () => void;
  onMenuOpen?: () => void;
  bottomOffset?: number;
}

/**
 * Floating toolbar above the footer nav bar.
 */
export default function CanvassBottomToolbar({
  visitedCount,
  totalCount,
  routeVisible,
  gpsFollowing,
  onNextDoor,
  onToggleRoute,
  onToggleGps,
  sessionActive = true,
  onAddAtCenter,
  fullscreen,
  onToggleFullscreen,
  onMenuOpen,
  bottomOffset = 72,
}: CanvassBottomToolbarProps) {
  return (
    <div
      style={{
        position: 'absolute',
        bottom: bottomOffset,
        left: '50%',
        transform: 'translateX(-50%)',
        zIndex: 1000,
        background: 'rgba(0,0,0,0.8)',
        borderRadius: 12,
        padding: '6px 10px',
        display: 'flex',
        alignItems: 'center',
        gap: 6,
      }}
    >
      {onMenuOpen && (
        <Button
          type="default"
          icon={<MenuOutlined />}
          onClick={onMenuOpen}
          size="middle"
          aria-label="Open menu"
        />
      )}
      {sessionActive && (
        <>
          <Button
            type="primary"
            icon={<ArrowRightOutlined />}
            onClick={onNextDoor}
            size="middle"
            aria-label="Next door"
          >
            Next
          </Button>
          <Button
            type={routeVisible ? 'primary' : 'default'}
            icon={<NodeIndexOutlined />}
            onClick={onToggleRoute}
            size="middle"
            ghost={routeVisible}
            aria-label="Toggle walking route"
          />
        </>
      )}
      <Button
        type={gpsFollowing ? 'primary' : 'default'}
        icon={<AimOutlined />}
        onClick={onToggleGps}
        size="middle"
        ghost={gpsFollowing}
        aria-label="Toggle GPS following"
      />
      {onToggleFullscreen && (
        <Button
          type={fullscreen ? 'primary' : 'default'}
          icon={fullscreen ? <FullscreenExitOutlined /> : <FullscreenOutlined />}
          onClick={onToggleFullscreen}
          size="middle"
          aria-label={fullscreen ? 'Exit fullscreen' : 'Enter fullscreen'}
        />
      )}
      {onAddAtCenter && (
        <Button
          type="default"
          icon={<PlusOutlined />}
          onClick={onAddAtCenter}
          size="middle"
          aria-label="Add location at crosshair"
        />
      )}
      {sessionActive && (
        <Badge
          count={`${visitedCount}/${totalCount}`}
          style={{
            backgroundColor: visitedCount === totalCount && totalCount > 0 ? '#27ae60' : '#3498db',
            fontSize: 12,
          }}
          overflowCount={99}
        />
      )}
    </div>
  );
}
