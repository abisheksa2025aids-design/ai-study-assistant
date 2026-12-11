import { useEffect, useState } from 'react';
import api from '../api';

export default function MaterialsPage() {
  const [materials, setMaterials] = useState([]);
  const [file, setFile] = useState(null);
  const [loading, setLoading] = useState(true);
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');

  async function fetchMaterials() {
    try {
      const res = await api.get('/materials');
      setMaterials(res.data.materials || []);
    } catch (err) {
      setError(err.response?.data?.error || 'Failed to load study materials.');
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    fetchMaterials();
  }, []);

  function handleFileChange(e) {
    setError('');
    setSuccess('');
    const selected = e.target.files?.[0];
    if (!selected) {
      setFile(null);
      return;
    }

    const ext = selected.name.split('.').pop().toLowerCase();
    if (ext !== 'pdf' && ext !== 'txt') {
      setError('Invalid file type. Only PDF and TXT files are supported.');
      e.target.value = '';
      setFile(null);
      return;
    }

    if (selected.size > 5 * 1024 * 1024) {
      setError('File size exceeds the 5MB limit.');
      e.target.value = '';
      setFile(null);
      return;
    }

    setFile(selected);
  }

  async function handleUpload(e) {
    e.preventDefault();
    setError('');
    setSuccess('');

    if (!file) {
      setError('Please select a PDF or TXT file to upload.');
      return;
    }

    const formData = new FormData();
    formData.append('file', file);

    setUploading(true);
    try {
      const res = await api.post('/materials/upload', formData, {
        headers: { 'Content-Type': 'multipart/form-data' },
      });
      setMaterials((prev) => [res.data.material, ...prev]);
      setSuccess(`"${res.data.material.fileName}" uploaded and indexed successfully!`);
      setFile(null);
      e.target.reset();
    } catch (err) {
      setError(err.response?.data?.error || 'Upload failed. Please try again.');
    } finally {
      setUploading(false);
    }
  }

  async function handleDelete(id) {
    setError('');
    setSuccess('');
    try {
      await api.delete(`/materials/${id}`);
      setMaterials((prev) => prev.filter((m) => m._id !== id));
      setSuccess('Study material deleted.');
    } catch (err) {
      setError(err.response?.data?.error || 'Failed to delete study material.');
    }
  }

  return (
    <div className="container">
      <div className="page-header">
        <div>
          <h1>Upload Study Materials</h1>
          <p className="subtitle">
            Upload PDF or TXT files (max 5MB) to power AI Q&amp;A and Quiz generation.
          </p>
        </div>
      </div>

      {error && <div className="alert alert-error">{error}</div>}
      {success && <div className="alert alert-success">{success}</div>}

      <div className="card">
        <h2 style={{ fontSize: '1.15rem', marginBottom: '1rem' }}>Upload New File</h2>
        <form onSubmit={handleUpload}>
          <div className="form-group">
            <label htmlFor="material-file">Select PDF or TXT File</label>
            <input
              id="material-file"
              type="file"
              accept=".pdf,.txt,application/pdf,text/plain"
              className="form-control"
              onChange={handleFileChange}
            />
          </div>
          <button type="submit" className="btn btn-primary" disabled={uploading || !file}>
            {uploading ? 'Extracting & Indexing...' : 'Upload Material'}
          </button>
        </form>
      </div>

      {loading ? (
        <div className="loading-box">Loading uploaded materials...</div>
      ) : materials.length === 0 ? (
        <div className="empty-state">
          No study materials uploaded yet. Upload a PDF or TXT file above to get started!
        </div>
      ) : (
        <div className="item-list">
          {materials.map((mat) => (
            <div key={mat._id} className="item-card">
              <div className="item-header">
                <div>
                  <h3>{mat.fileName}</h3>
                  <div className="item-meta">
                    <span className="badge">{mat.fileType.toUpperCase()}</span>{' '}
                    &bull; {mat.chunkCount} chunks &bull; Uploaded{' '}
                    {new Date(mat.createdAt).toLocaleString()}
                  </div>
                </div>
                <button
                  type="button"
                  className="btn btn-danger btn-sm"
                  onClick={() => handleDelete(mat._id)}
                >
                  Delete
                </button>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
