import { useState } from 'react';
import { Modal, Form, Input, message } from 'antd';
import { mediaApi } from '@/lib/media-api';
import axios from 'axios';

interface CreateAlbumModalProps {
  open: boolean;
  onClose: () => void;
  onSuccess: () => void;
  selectedPhotoIds?: number[];
}

export default function CreateAlbumModal({
  open,
  onClose,
  onSuccess,
  selectedPhotoIds = [],
}: CreateAlbumModalProps) {
  const [form] = Form.useForm();
  const [loading, setLoading] = useState(false);

  const handleCreate = async () => {
    try {
      const values = await form.validateFields();
      setLoading(true);
      await mediaApi.post('/albums', {
        title: values.title,
        description: values.description,
        photoIds: selectedPhotoIds.length > 0 ? selectedPhotoIds : undefined,
      });
      message.success('Album created');
      form.resetFields();
      onSuccess();
    } catch (error: unknown) {
      if (axios.isAxiosError(error) && error.response?.data?.message) {
        message.error(error.response.data.message);
      }
    } finally {
      setLoading(false);
    }
  };

  return (
    <Modal
      title="Create Album"
      open={open}
      onOk={handleCreate}
      onCancel={onClose}
      confirmLoading={loading}
      okText="Create"
    >
      <Form form={form} layout="vertical">
        <Form.Item name="title" label="Title" rules={[{ required: true, message: 'Title is required' }]}>
          <Input placeholder="Album title" />
        </Form.Item>
        <Form.Item name="description" label="Description">
          <Input.TextArea rows={3} placeholder="Optional description" />
        </Form.Item>
      </Form>
      {selectedPhotoIds.length > 0 && (
        <div style={{ color: '#999', fontSize: 12 }}>
          {selectedPhotoIds.length} photo{selectedPhotoIds.length > 1 ? 's' : ''} will be added to this album
        </div>
      )}
    </Modal>
  );
}
