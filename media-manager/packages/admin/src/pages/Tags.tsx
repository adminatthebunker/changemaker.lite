import { useState, useEffect } from 'react';
import {
  DndContext,
  closestCenter,
  KeyboardSensor,
  PointerSensor,
  TouchSensor,
  useSensor,
  useSensors,
  DragEndEvent,
} from '@dnd-kit/core';
import {
  arrayMove,
  SortableContext,
  sortableKeyboardCoordinates,
  verticalListSortingStrategy,
  useSortable,
} from '@dnd-kit/sortable';
import { CSS } from '@dnd-kit/utilities';
import GenerateTagsTab from '../components/tags/GenerateTagsTab';
import ManualTagsTab from '../components/tags/ManualTagsTab';

type TabType = 'manage' | 'generate' | 'apply';

interface TagCategory {
  id: number;
  name: string;
  displayOrder: number;
  tagCount?: number;
  createdAt: string;
}

interface Tag {
  id: number;
  categoryId: number;
  name: string;
  displayOrder: number;
  usageCount?: number;
  createdAt: string;
}

function SortableCategoryCard({
  category,
  tags,
  isExpanded,
  onToggleExpand,
  onEditCategory,
  onDeleteCategory,
  onAddTag,
  onEditTag,
  onDeleteTag,
  onReorderTags,
}: {
  category: TagCategory;
  tags: Tag[];
  isExpanded: boolean;
  onToggleExpand: () => void;
  onEditCategory: (category: TagCategory) => void;
  onDeleteCategory: (id: number) => void;
  onAddTag: (categoryId: number) => void;
  onEditTag: (tag: Tag) => void;
  onDeleteTag: (id: number) => void;
  onReorderTags: (categoryId: number, items: { id: number; displayOrder: number }[]) => void;
}) {
  const {
    attributes,
    listeners,
    setNodeRef,
    transform,
    transition,
    isDragging,
  } = useSortable({ id: category.id });

  const style = {
    transform: CSS.Transform.toString(transform),
    transition,
    opacity: isDragging ? 0.5 : 1,
  };

  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 8 } }),
    useSensor(TouchSensor, { activationConstraint: { delay: 250, tolerance: 5 } }),
    useSensor(KeyboardSensor, {
      coordinateGetter: sortableKeyboardCoordinates,
    })
  );

  const handleTagDragEnd = (event: DragEndEvent) => {
    const { active, over } = event;
    if (over && active.id !== over.id) {
      const oldIndex = tags.findIndex(t => t.id === active.id);
      const newIndex = tags.findIndex(t => t.id === over.id);
      const newTags = arrayMove(tags, oldIndex, newIndex);
      onReorderTags(
        category.id,
        newTags.map((t, i) => ({ id: t.id, displayOrder: i }))
      );
    }
  };

  return (
    <div
      ref={setNodeRef}
      style={style}
      className="bg-gray-800 rounded-lg border border-gray-700 overflow-hidden"
    >
      <div className="flex items-center gap-3 p-4">
        {/* Drag handle */}
        <div
          {...attributes}
          {...listeners}
          className="cursor-grab active:cursor-grabbing p-2 hover:bg-gray-700 rounded min-w-[44px] min-h-[44px] md:min-w-0 md:min-h-0 flex items-center justify-center"
        >
          <svg className="w-5 h-5 text-gray-500" fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 8h16M4 16h16" />
          </svg>
        </div>

        {/* Expand/collapse button */}
        <button
          onClick={onToggleExpand}
          className="p-1 hover:bg-gray-700 rounded"
        >
          <svg
            className={`w-5 h-5 text-gray-400 transition-transform ${isExpanded ? 'rotate-90' : ''}`}
            fill="none"
            stroke="currentColor"
            viewBox="0 0 24 24"
          >
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 5l7 7-7 7" />
          </svg>
        </button>

        {/* Category info */}
        <div className="flex-1 min-w-0">
          <h3 className="font-medium text-white">{category.name}</h3>
          <p className="text-sm text-gray-400">{tags.length} tags</p>
        </div>

        {/* Actions */}
        <div className="flex items-center gap-2">
          <button
            onClick={() => onAddTag(category.id)}
            className="p-2 rounded bg-green-500/20 text-green-400 hover:bg-green-500/30 transition-colors"
            title="Add tag"
          >
            <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 4v16m8-8H4" />
            </svg>
          </button>
          <button
            onClick={() => onEditCategory(category)}
            className="p-2 rounded bg-gray-700 text-gray-300 hover:bg-gray-600 transition-colors"
            title="Edit category"
          >
            <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M11 5H6a2 2 0 00-2 2v11a2 2 0 002 2h11a2 2 0 002-2v-5m-1.414-9.414a2 2 0 112.828 2.828L11.828 15H9v-2.828l8.586-8.586z" />
            </svg>
          </button>
          <button
            onClick={() => onDeleteCategory(category.id)}
            className="p-2 rounded bg-red-500/20 text-red-400 hover:bg-red-500/30 transition-colors"
            title="Delete category"
          >
            <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16" />
            </svg>
          </button>
        </div>
      </div>

      {/* Tags list (expandable) */}
      {isExpanded && (
        <div className="border-t border-gray-700 p-4 bg-gray-850">
          {tags.length === 0 ? (
            <p className="text-gray-500 text-sm text-center py-4">No tags in this category</p>
          ) : (
            <DndContext
              sensors={sensors}
              collisionDetection={closestCenter}
              onDragEnd={handleTagDragEnd}
            >
              <SortableContext items={tags.map(t => t.id)} strategy={verticalListSortingStrategy}>
                <div className="space-y-2">
                  {tags.map(tag => (
                    <SortableTagItem
                      key={tag.id}
                      tag={tag}
                      onEdit={onEditTag}
                      onDelete={onDeleteTag}
                    />
                  ))}
                </div>
              </SortableContext>
            </DndContext>
          )}
        </div>
      )}
    </div>
  );
}

function SortableTagItem({
  tag,
  onEdit,
  onDelete,
}: {
  tag: Tag;
  onEdit: (tag: Tag) => void;
  onDelete: (id: number) => void;
}) {
  const {
    attributes,
    listeners,
    setNodeRef,
    transform,
    transition,
    isDragging,
  } = useSortable({ id: tag.id });

  const style = {
    transform: CSS.Transform.toString(transform),
    transition,
    opacity: isDragging ? 0.5 : 1,
  };

  return (
    <div
      ref={setNodeRef}
      style={style}
      className="flex items-center gap-3 bg-gray-900 rounded-lg p-3"
    >
      <div
        {...attributes}
        {...listeners}
        className="cursor-grab active:cursor-grabbing p-1 hover:bg-gray-700 rounded min-w-[44px] min-h-[44px] md:min-w-0 md:min-h-0 flex items-center justify-center"
      >
        <svg className="w-4 h-4 text-gray-500" fill="none" stroke="currentColor" viewBox="0 0 24 24">
          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 8h16M4 16h16" />
        </svg>
      </div>

      <span className="flex-1 text-white">{tag.name}</span>

      {tag.usageCount !== undefined && (
        <span className="text-xs text-gray-500 px-2 py-1 bg-gray-800 rounded">
          {tag.usageCount} videos
        </span>
      )}

      <button
        onClick={() => onEdit(tag)}
        className="p-1.5 rounded bg-gray-700 text-gray-300 hover:bg-gray-600 transition-colors"
        title="Edit"
      >
        <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M11 5H6a2 2 0 00-2 2v11a2 2 0 002 2h11a2 2 0 002-2v-5m-1.414-9.414a2 2 0 112.828 2.828L11.828 15H9v-2.828l8.586-8.586z" />
        </svg>
      </button>

      <button
        onClick={() => onDelete(tag.id)}
        className="p-1.5 rounded bg-red-500/20 text-red-400 hover:bg-red-500/30 transition-colors"
        title="Delete"
      >
        <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16" />
        </svg>
      </button>
    </div>
  );
}

export default function Tags() {
  const [activeTab, setActiveTab] = useState<TabType>('manage');
  const [categories, setCategories] = useState<TagCategory[]>([]);
  const [tags, setTags] = useState<Tag[]>([]);
  const [loading, setLoading] = useState(true);
  const [expandedCategories, setExpandedCategories] = useState<Set<number>>(new Set());

  // Modal state
  const [categoryModalOpen, setCategoryModalOpen] = useState(false);
  const [tagModalOpen, setTagModalOpen] = useState(false);
  const [editingCategory, setEditingCategory] = useState<TagCategory | null>(null);
  const [editingTag, setEditingTag] = useState<Tag | null>(null);
  const [newTagCategoryId, setNewTagCategoryId] = useState<number | null>(null);

  // Form state
  const [categoryName, setCategoryName] = useState('');
  const [tagName, setTagName] = useState('');
  const [tagCategoryId, setTagCategoryId] = useState<number | null>(null);
  const [formError, setFormError] = useState('');
  const [formLoading, setFormLoading] = useState(false);

  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 8 } }),
    useSensor(TouchSensor, { activationConstraint: { delay: 250, tolerance: 5 } }),
    useSensor(KeyboardSensor, {
      coordinateGetter: sortableKeyboardCoordinates,
    })
  );

  useEffect(() => {
    loadData();
  }, []);

  const loadData = async () => {
    setLoading(true);
    try {
      const token = localStorage.getItem('accessToken');
      const headers = { Authorization: `Bearer ${token}` };

      const [categoriesRes, tagsRes] = await Promise.all([
        fetch('/api/admin/tags/categories', { headers }),
        fetch('/api/admin/tags', { headers }),
      ]);

      if (categoriesRes.ok) {
        const data = await categoriesRes.json();
        setCategories(data.data);
      }
      if (tagsRes.ok) {
        const data = await tagsRes.json();
        setTags(data.data);
      }
    } catch (error) {
      console.error('Failed to load tags data:', error);
    } finally {
      setLoading(false);
    }
  };

  const toggleCategoryExpand = (categoryId: number) => {
    setExpandedCategories(prev => {
      const newSet = new Set(prev);
      if (newSet.has(categoryId)) {
        newSet.delete(categoryId);
      } else {
        newSet.add(categoryId);
      }
      return newSet;
    });
  };

  // Category CRUD
  const openCategoryModal = (category?: TagCategory) => {
    if (category) {
      setEditingCategory(category);
      setCategoryName(category.name);
    } else {
      setEditingCategory(null);
      setCategoryName('');
    }
    setFormError('');
    setCategoryModalOpen(true);
  };

  const closeCategoryModal = () => {
    setCategoryModalOpen(false);
    setEditingCategory(null);
    setCategoryName('');
    setFormError('');
  };

  const saveCategory = async () => {
    if (!categoryName.trim()) {
      setFormError('Name is required');
      return;
    }

    setFormLoading(true);
    setFormError('');

    try {
      const token = localStorage.getItem('accessToken');
      const headers = {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
      };

      let res;
      if (editingCategory) {
        res = await fetch(`/api/admin/tags/categories/${editingCategory.id}`, {
          method: 'PUT',
          headers,
          body: JSON.stringify({ name: categoryName.trim() }),
        });
      } else {
        res = await fetch('/api/admin/tags/categories', {
          method: 'POST',
          headers,
          body: JSON.stringify({ name: categoryName.trim() }),
        });
      }

      if (res.ok) {
        closeCategoryModal();
        await loadData();
      } else {
        const data = await res.json();
        setFormError(data.error || 'Failed to save category');
      }
    } catch (error) {
      setFormError('Network error');
    } finally {
      setFormLoading(false);
    }
  };

  const deleteCategory = async (id: number) => {
    const category = categories.find(c => c.id === id);
    const categoryTags = tags.filter(t => t.categoryId === id);

    if (!confirm(`Delete category "${category?.name}"? ${categoryTags.length > 0 ? `This will also delete ${categoryTags.length} tags.` : ''}`)) {
      return;
    }

    try {
      const token = localStorage.getItem('accessToken');
      const res = await fetch(`/api/admin/tags/categories/${id}`, {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${token}` },
      });

      if (res.ok) {
        await loadData();
      }
    } catch (error) {
      console.error('Failed to delete category:', error);
    }
  };

  // Tag CRUD
  const openTagModal = (categoryId?: number, tag?: Tag) => {
    if (tag) {
      setEditingTag(tag);
      setTagName(tag.name);
      setTagCategoryId(tag.categoryId);
    } else {
      setEditingTag(null);
      setTagName('');
      setTagCategoryId(categoryId || null);
    }
    setNewTagCategoryId(categoryId || null);
    setFormError('');
    setTagModalOpen(true);
  };

  const closeTagModal = () => {
    setTagModalOpen(false);
    setEditingTag(null);
    setTagName('');
    setTagCategoryId(null);
    setNewTagCategoryId(null);
    setFormError('');
  };

  const saveTag = async () => {
    if (!tagName.trim()) {
      setFormError('Name is required');
      return;
    }

    const categoryId = tagCategoryId || newTagCategoryId;
    if (!categoryId) {
      setFormError('Category is required');
      return;
    }

    setFormLoading(true);
    setFormError('');

    try {
      const token = localStorage.getItem('accessToken');
      const headers = {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
      };

      let res;
      if (editingTag) {
        res = await fetch(`/api/admin/tags/${editingTag.id}`, {
          method: 'PUT',
          headers,
          body: JSON.stringify({
            name: tagName.trim(),
            categoryId: categoryId,
          }),
        });
      } else {
        res = await fetch('/api/admin/tags', {
          method: 'POST',
          headers,
          body: JSON.stringify({
            name: tagName.trim(),
            categoryId: categoryId,
          }),
        });
      }

      if (res.ok) {
        closeTagModal();
        await loadData();
        // Expand the category
        setExpandedCategories(prev => new Set(prev).add(categoryId));
      } else {
        const data = await res.json();
        setFormError(data.error || 'Failed to save tag');
      }
    } catch (error) {
      setFormError('Network error');
    } finally {
      setFormLoading(false);
    }
  };

  const deleteTag = async (id: number) => {
    const tag = tags.find(t => t.id === id);
    if (!confirm(`Delete tag "${tag?.name}"? ${(tag?.usageCount || 0) > 0 ? `This tag is used by ${tag?.usageCount} videos.` : ''}`)) {
      return;
    }

    try {
      const token = localStorage.getItem('accessToken');
      const res = await fetch(`/api/admin/tags/${id}`, {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${token}` },
      });

      if (res.ok) {
        await loadData();
      }
    } catch (error) {
      console.error('Failed to delete tag:', error);
    }
  };

  // Reordering
  const handleCategoryDragEnd = async (event: DragEndEvent) => {
    const { active, over } = event;

    if (over && active.id !== over.id) {
      const oldIndex = categories.findIndex(c => c.id === active.id);
      const newIndex = categories.findIndex(c => c.id === over.id);

      const newCategories = arrayMove(categories, oldIndex, newIndex);
      setCategories(newCategories);

      try {
        const token = localStorage.getItem('accessToken');
        await fetch('/api/admin/tags/categories/reorder', {
          method: 'PUT',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${token}`,
          },
          body: JSON.stringify({
            items: newCategories.map((c, i) => ({ id: c.id, displayOrder: i })),
          }),
        });
      } catch (error) {
        console.error('Failed to reorder categories:', error);
        loadData();
      }
    }
  };

  const handleTagReorder = async (_categoryId: number, items: { id: number; displayOrder: number }[]) => {
    // Update local state optimistically
    const updatedTags = tags.map(tag => {
      const item = items.find(i => i.id === tag.id);
      return item ? { ...tag, displayOrder: item.displayOrder } : tag;
    });
    setTags(updatedTags);

    try {
      const token = localStorage.getItem('accessToken');
      await fetch('/api/admin/tags/reorder', {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ items }),
      });
    } catch (error) {
      console.error('Failed to reorder tags:', error);
      loadData();
    }
  };

  const getTagsForCategory = (categoryId: number) =>
    tags
      .filter(t => t.categoryId === categoryId)
      .sort((a, b) => a.displayOrder - b.displayOrder);

  if (loading) {
    return (
      <div className="flex items-center justify-center h-64">
        <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-purple-500"></div>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* Header with Tabs */}
      <div className="flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
        <div className="flex items-center gap-4 md:gap-6 overflow-x-auto scrollbar-hide -mx-4 px-4 md:mx-0 md:px-0">
          <button
            onClick={() => setActiveTab('manage')}
            className={`text-lg md:text-2xl font-bold transition-colors whitespace-nowrap ${
              activeTab === 'manage' ? 'text-white' : 'text-gray-500 hover:text-gray-300'
            }`}
          >
            Manage
          </button>
          <span className="text-gray-600">|</span>
          <button
            onClick={() => setActiveTab('generate')}
            className={`text-lg md:text-2xl font-bold transition-colors flex items-center gap-2 whitespace-nowrap ${
              activeTab === 'generate' ? 'text-white' : 'text-gray-500 hover:text-gray-300'
            }`}
          >
            <svg className="w-5 h-5 md:w-6 md:h-6" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M13 10V3L4 14h7v7l9-11h-7z" />
            </svg>
            Generate
          </button>
          <span className="text-gray-600">|</span>
          <button
            onClick={() => setActiveTab('apply')}
            className={`text-lg md:text-2xl font-bold transition-colors flex items-center gap-2 whitespace-nowrap ${
              activeTab === 'apply' ? 'text-white' : 'text-gray-500 hover:text-gray-300'
            }`}
          >
            <svg className="w-5 h-5 md:w-6 md:h-6" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M7 7h.01M7 3h5c.512 0 1.024.195 1.414.586l7 7a2 2 0 010 2.828l-7 7a2 2 0 01-2.828 0l-7-7A1.994 1.994 0 013 12V7a4 4 0 014-4z" />
            </svg>
            Apply
          </button>
        </div>
        {activeTab === 'manage' && (
          <button
            onClick={() => openCategoryModal()}
            className="px-4 py-2 bg-purple-600 text-white rounded-lg hover:bg-purple-700 transition-colors flex items-center gap-2 self-start md:self-auto"
          >
            <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 4v16m8-8H4" />
            </svg>
            <span className="hidden md:inline">New Category</span>
            <span className="md:hidden">New</span>
          </button>
        )}
      </div>

      {/* Generate Tab */}
      {activeTab === 'generate' && <GenerateTagsTab />}

      {/* Apply Tags Tab */}
      {activeTab === 'apply' && <ManualTagsTab />}

      {/* Manage Tab */}
      {activeTab === 'manage' && (
        <>
          {/* Description */}
          <p className="text-gray-400 text-sm">Manage tag categories and tags for video classification</p>

      {/* Stats */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        <div className="bg-gray-800 rounded-lg p-4 border border-gray-700">
          <div className="text-sm text-gray-400 mb-1">Categories</div>
          <div className="text-2xl font-bold text-white">{categories.length}</div>
        </div>
        <div className="bg-gray-800 rounded-lg p-4 border border-gray-700">
          <div className="text-sm text-gray-400 mb-1">Total Tags</div>
          <div className="text-2xl font-bold text-white">{tags.length}</div>
        </div>
        <div className="bg-gray-800 rounded-lg p-4 border border-gray-700">
          <div className="text-sm text-gray-400 mb-1">Tagged Videos</div>
          <div className="text-2xl font-bold text-white">
            {tags.reduce((sum, t) => sum + (t.usageCount || 0), 0)}
          </div>
        </div>
      </div>

      {/* Categories List */}
      {categories.length === 0 ? (
        <div className="bg-gray-800 rounded-lg p-8 text-center border border-gray-700">
          <svg className="w-16 h-16 text-gray-600 mx-auto mb-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M7 7h.01M7 3h5c.512 0 1.024.195 1.414.586l7 7a2 2 0 010 2.828l-7 7a2 2 0 01-2.828 0l-7-7A1.994 1.994 0 013 12V7a4 4 0 014-4z" />
          </svg>
          <p className="text-gray-400">No categories yet</p>
          <p className="text-sm text-gray-500 mt-1">Create your first category to start organizing tags</p>
        </div>
      ) : (
        <DndContext
          sensors={sensors}
          collisionDetection={closestCenter}
          onDragEnd={handleCategoryDragEnd}
        >
          <SortableContext items={categories.map(c => c.id)} strategy={verticalListSortingStrategy}>
            <div className="space-y-3">
              {categories.map(category => (
                <SortableCategoryCard
                  key={category.id}
                  category={category}
                  tags={getTagsForCategory(category.id)}
                  isExpanded={expandedCategories.has(category.id)}
                  onToggleExpand={() => toggleCategoryExpand(category.id)}
                  onEditCategory={openCategoryModal}
                  onDeleteCategory={deleteCategory}
                  onAddTag={(categoryId) => openTagModal(categoryId)}
                  onEditTag={(tag) => openTagModal(tag.categoryId, tag)}
                  onDeleteTag={deleteTag}
                  onReorderTags={handleTagReorder}
                />
              ))}
            </div>
          </SortableContext>
        </DndContext>
      )}

      {/* Category Modal */}
      {categoryModalOpen && (
        <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50">
          <div className="bg-gray-800 rounded-lg p-6 w-full max-w-md mx-4 border border-gray-700">
            <h2 className="text-xl font-bold text-white mb-4">
              {editingCategory ? 'Edit Category' : 'New Category'}
            </h2>

            <div className="space-y-4">
              <div>
                <label className="block text-sm text-gray-400 mb-1">Name</label>
                <input
                  type="text"
                  value={categoryName}
                  onChange={(e) => setCategoryName(e.target.value)}
                  placeholder="e.g., Act, Hair Color, Body Type"
                  className="w-full bg-gray-900 border border-gray-700 rounded-lg px-3 py-2 text-white focus:outline-none focus:ring-2 focus:ring-purple-500"
                  autoFocus
                />
              </div>

              {formError && (
                <p className="text-red-400 text-sm">{formError}</p>
              )}
            </div>

            <div className="flex justify-end gap-3 mt-6">
              <button
                onClick={closeCategoryModal}
                disabled={formLoading}
                className="px-4 py-2 bg-gray-700 text-white rounded-lg hover:bg-gray-600 transition-colors"
              >
                Cancel
              </button>
              <button
                onClick={saveCategory}
                disabled={formLoading}
                className="px-4 py-2 bg-purple-600 text-white rounded-lg hover:bg-purple-700 transition-colors disabled:opacity-50"
              >
                {formLoading ? 'Saving...' : 'Save'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Tag Modal */}
      {tagModalOpen && (
        <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50">
          <div className="bg-gray-800 rounded-lg p-6 w-full max-w-md mx-4 border border-gray-700">
            <h2 className="text-xl font-bold text-white mb-4">
              {editingTag ? 'Edit Tag' : 'New Tag'}
            </h2>

            <div className="space-y-4">
              <div>
                <label className="block text-sm text-gray-400 mb-1">Name</label>
                <input
                  type="text"
                  value={tagName}
                  onChange={(e) => setTagName(e.target.value)}
                  placeholder="e.g., Blonde, Anal, Outdoor"
                  className="w-full bg-gray-900 border border-gray-700 rounded-lg px-3 py-2 text-white focus:outline-none focus:ring-2 focus:ring-purple-500"
                  autoFocus
                />
              </div>

              <div>
                <label className="block text-sm text-gray-400 mb-1">Category</label>
                <select
                  value={tagCategoryId || newTagCategoryId || ''}
                  onChange={(e) => setTagCategoryId(parseInt(e.target.value))}
                  className="w-full bg-gray-900 border border-gray-700 rounded-lg px-3 py-2 text-white focus:outline-none focus:ring-2 focus:ring-purple-500"
                >
                  <option value="">Select a category</option>
                  {categories.map(cat => (
                    <option key={cat.id} value={cat.id}>{cat.name}</option>
                  ))}
                </select>
              </div>

              {formError && (
                <p className="text-red-400 text-sm">{formError}</p>
              )}
            </div>

            <div className="flex justify-end gap-3 mt-6">
              <button
                onClick={closeTagModal}
                disabled={formLoading}
                className="px-4 py-2 bg-gray-700 text-white rounded-lg hover:bg-gray-600 transition-colors"
              >
                Cancel
              </button>
              <button
                onClick={saveTag}
                disabled={formLoading}
                className="px-4 py-2 bg-purple-600 text-white rounded-lg hover:bg-purple-700 transition-colors disabled:opacity-50"
              >
                {formLoading ? 'Saving...' : 'Save'}
              </button>
            </div>
          </div>
        </div>
      )}
        </>
      )}
    </div>
  );
}
