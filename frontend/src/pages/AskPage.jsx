import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import api from '../api';

export default function AskPage() {
  const [materials, setMaterials] = useState([]);
  const [selectedMaterialId, setSelectedMaterialId] = useState('');
  const [question, setQuestion] = useState('');
  const [answerData, setAnswerData] = useState(null);
  const [loadingMaterials, setLoadingMaterials] = useState(true);
  const [asking, setAsking] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    async function loadMaterials() {
      try {
        const res = await api.get('/materials');
        setMaterials(res.data.materials || []);
      } catch (err) {
        setError(err.response?.data?.error || 'Failed to load study materials.');
      } finally {
        setLoadingMaterials(false);
      }
    }
    loadMaterials();
  }, []);

  async function handleAsk(e) {
    e.preventDefault();
    setError('');

    if (!question.trim()) {
      setError('Please enter a question.');
      return;
    }

    setAsking(true);
    setAnswerData(null);
    try {
      const res = await api.post('/ai/ask', {
        question: question.trim(),
        materialId: selectedMaterialId || undefined,
      });
      setAnswerData(res.data);
    } catch (err) {
      setError(err.response?.data?.error || 'Failed to get an answer from AI.');
    } finally {
      setAsking(false);
    }
  }

  return (
    <div className="container">
      <div className="page-header">
        <div>
          <h1>Ask AI Questions (RAG)</h1>
          <p className="subtitle">
            Ask questions about your uploaded study materials and get grounded AI answers.
          </p>
        </div>
      </div>

      {error && <div className="alert alert-error">{error}</div>}

      {loadingMaterials ? (
        <div className="loading-box">Loading your study materials...</div>
      ) : materials.length === 0 ? (
        <div className="empty-state">
          <p style={{ marginBottom: '1rem' }}>
            You need to upload at least one PDF or TXT study material before asking questions.
          </p>
          <Link to="/materials" className="btn btn-primary">
            Upload Study Material
          </Link>
        </div>
      ) : (
        <>
          <div className="card">
            <form onSubmit={handleAsk}>
              <div className="form-group">
                <label htmlFor="material-select">Study Material Scope</label>
                <select
                  id="material-select"
                  className="form-control"
                  value={selectedMaterialId}
                  onChange={(e) => setSelectedMaterialId(e.target.value)}
                >
                  <option value="">All Uploaded Materials</option>
                  {materials.map((m) => (
                    <option key={m._id} value={m._id}>
                      {m.fileName} ({m.fileType.toUpperCase()})
                    </option>
                  ))}
                </select>
              </div>

              <div className="form-group">
                <label htmlFor="question-input">Your Question</label>
                <textarea
                  id="question-input"
                  className="form-control"
                  value={question}
                  onChange={(e) => setQuestion(e.target.value)}
                  placeholder="e.g., What are the four necessary conditions for a deadlock?"
                  required
                />
              </div>

              <button type="submit" className="btn btn-primary" disabled={asking}>
                {asking ? 'Searching materials & generating answer...' : 'Ask AI'}
              </button>
            </form>
          </div>

          {asking && <div className="loading-box">Thinking based on your study materials...</div>}

          {answerData && (
            <div className="card">
              <h2 style={{ fontSize: '1.15rem', marginBottom: '0.75rem' }}>AI Answer</h2>
              <div className="answer-box">{answerData.answer}</div>
              {answerData.sources && answerData.sources.length > 0 && (
                <div className="sources-list">
                  <strong>Sources used:</strong> {answerData.sources.join(', ')}
                  {answerData.cached && ' (from cache)'}
                </div>
              )}
            </div>
          )}
        </>
      )}
    </div>
  );
}
