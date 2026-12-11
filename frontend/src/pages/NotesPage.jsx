import { useEffect, useState } from 'react';
import api from '../api';

export default function NotesPage() {
  const [notes, setNotes] = useState([]);
  const [title, setTitle] = useState('');
  const [content, setContent] = useState('');
  const [editingId, setEditingId] = useState(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');

  async function fetchNotes() {
    try {
      const res = await api.get('/notes');
      setNotes(res.data.notes || []);
    } catch (err) {
      setError(err.response?.data?.error || 'Failed to load notes.');
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    fetchNotes();
  }, []);

  async function handleSubmit(e) {
    e.preventDefault();
    setError('');
    setSuccess('');

    if (!title.trim() || !content.trim()) {
      setError('Both title and content are required.');
      return;
    }

    setSaving(true);
    try {
      if (editingId) {
        const res = await api.put(`/notes/${editingId}`, {
          title: title.trim(),
          content: content.trim(),
        });
        setNotes((prev) => prev.map((n) => (n._id === editingId ? res.data.note : n)));
        setSuccess('Note updated successfully.');
        setEditingId(null);
      } else {
        const res = await api.post('/notes', {
          title: title.trim(),
          content: content.trim(),
        });
        setNotes((prev) => [res.data.note, ...prev]);
        setSuccess('Note created successfully.');
      }
      setTitle('');
      setContent('');
    } catch (err) {
      setError(err.response?.data?.error || 'Failed to save note.');
    } finally {
      setSaving(false);
    }
  }

  function handleEdit(note) {
    setEditingId(note._id);
    setTitle(note.title);
    setContent(note.content);
    setError('');
    setSuccess('');
  }

  function handleCancelEdit() {
    setEditingId(null);
    setTitle('');
    setContent('');
  }

  async function handleDelete(id) {
    setError('');
    setSuccess('');
    try {
      await api.delete(`/notes/${id}`);
      setNotes((prev) => prev.filter((n) => n._id !== id));
      if (editingId === id) handleCancelEdit();
      setSuccess('Note deleted successfully.');
    } catch (err) {
      setError(err.response?.data?.error || 'Failed to delete note.');
    }
  }

  return (
    <div className="container">
      <div className="page-header">
        <div>
          <h1>Study Notes</h1>
          <p className="subtitle">Create, edit, and manage your personal study notes.</p>
        </div>
      </div>

      {error && <div className="alert alert-error">{error}</div>}
      {success && <div className="alert alert-success">{success}</div>}

      <div className="card">
        <h2 style={{ fontSize: '1.15rem', marginBottom: '1rem' }}>
          {editingId ? 'Edit Note' : 'Create New Note'}
        </h2>
        <form onSubmit={handleSubmit}>
          <div className="form-group">
            <label htmlFor="note-title">Title</label>
            <input
              id="note-title"
              type="text"
              className="form-control"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="e.g., Operating Systems - Deadlocks"
              required
            />
          </div>
          <div className="form-group">
            <label htmlFor="note-content">Content</label>
            <textarea
              id="note-content"
              className="form-control"
              value={content}
              onChange={(e) => setContent(e.target.value)}
              placeholder="Write your study notes here..."
              required
            />
          </div>
          <div style={{ display: 'flex', gap: '0.5rem' }}>
            <button type="submit" className="btn btn-primary" disabled={saving}>
              {saving ? 'Saving...' : editingId ? 'Update Note' : 'Save Note'}
            </button>
            {editingId && (
              <button type="button" className="btn btn-secondary" onClick={handleCancelEdit}>
                Cancel
              </button>
            )}
          </div>
        </form>
      </div>

      {loading ? (
        <div className="loading-box">Loading your notes...</div>
      ) : notes.length === 0 ? (
        <div className="empty-state">
          No study notes yet. Create your first note above to get started!
        </div>
      ) : (
        <div className="item-list">
          {notes.map((note) => (
            <div key={note._id} className="item-card">
              <div className="item-header">
                <div>
                  <h3>{note.title}</h3>
                  <div className="item-meta">
                    Updated: {new Date(note.updatedAt).toLocaleString()}
                  </div>
                </div>
                <div className="item-actions">
                  <button
                    type="button"
                    className="btn btn-secondary btn-sm"
                    onClick={() => handleEdit(note)}
                  >
                    Edit
                  </button>
                  <button
                    type="button"
                    className="btn btn-danger btn-sm"
                    onClick={() => handleDelete(note._id)}
                  >
                    Delete
                  </button>
                </div>
              </div>
              <p style={{ whiteSpace: 'pre-wrap', marginTop: '0.5rem' }}>{note.content}</p>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
