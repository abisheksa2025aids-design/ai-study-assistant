import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import api from '../api';

export default function DashboardPage({ user }) {
  const [stats, setStats] = useState({ notes: 0, materials: 0, quizzes: 0 });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    async function loadStats() {
      try {
        const [notesRes, materialsRes, scoresRes] = await Promise.all([
          api.get('/notes'),
          api.get('/materials'),
          api.get('/scores'),
        ]);
        setStats({
          notes: notesRes.data.notes?.length || 0,
          materials: materialsRes.data.materials?.length || 0,
          quizzes: scoresRes.data.scores?.length || 0,
        });
      } catch (err) {
        setError(err.response?.data?.error || 'Failed to load dashboard statistics.');
      } finally {
        setLoading(false);
      }
    }
    loadStats();
  }, []);

  return (
    <div className="container">
      <div className="page-header">
        <div>
          <h1>Welcome, {user?.name || 'Student'}!</h1>
          <p className="subtitle">Here is an overview of your study progress.</p>
        </div>
      </div>

      {error && <div className="alert alert-error">{error}</div>}

      {loading ? (
        <div className="loading-box">Loading dashboard...</div>
      ) : (
        <>
          <div className="stats-grid">
            <div className="stat-card">
              <div className="stat-label">Study Notes</div>
              <div className="stat-value">{stats.notes}</div>
            </div>
            <div className="stat-card">
              <div className="stat-label">Uploaded Materials</div>
              <div className="stat-value">{stats.materials}</div>
            </div>
            <div className="stat-card">
              <div className="stat-label">Quizzes Completed</div>
              <div className="stat-value">{stats.quizzes}</div>
            </div>
          </div>

          <h2 style={{ fontSize: '1.2rem', marginBottom: '1rem' }}>Quick Navigation</h2>
          <div className="quick-actions">
            <Link to="/notes" className="action-card">
              <h3>Study Notes</h3>
              <p>Create, edit, and organize your personal study notes.</p>
            </Link>
            <Link to="/materials" className="action-card">
              <h3>Upload Materials</h3>
              <p>Upload PDF or TXT files for AI indexing and Q&amp;A.</p>
            </Link>
            <Link to="/ask" className="action-card">
              <h3>Ask AI Questions</h3>
              <p>Get answers grounded in your uploaded study materials.</p>
            </Link>
            <Link to="/quiz" className="action-card">
              <h3>Take a Quiz</h3>
              <p>Generate 5 multiple-choice questions to test yourself.</p>
            </Link>
            <Link to="/history" className="action-card">
              <h3>Quiz History</h3>
              <p>Review past quiz scores and detailed explanations.</p>
            </Link>
          </div>
        </>
      )}
    </div>
  );
}
