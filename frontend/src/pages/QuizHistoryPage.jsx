import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import api from '../api';

export default function QuizHistoryPage() {
  const [scores, setScores] = useState([]);
  const [expandedId, setExpandedId] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    async function loadScores() {
      try {
        const res = await api.get('/scores');
        setScores(res.data.scores || []);
      } catch (err) {
        setError(err.response?.data?.error || 'Failed to load quiz history.');
      } finally {
        setLoading(false);
      }
    }
    loadScores();
  }, []);

  return (
    <div className="container">
      <div className="page-header">
        <div>
          <h1>Quiz History</h1>
          <p className="subtitle">Review your past quiz attempts, scores, and explanations.</p>
        </div>
        <Link to="/quiz" className="btn btn-primary">
          Take New Quiz
        </Link>
      </div>

      {error && <div className="alert alert-error">{error}</div>}

      {loading ? (
        <div className="loading-box">Loading quiz history...</div>
      ) : scores.length === 0 ? (
        <div className="empty-state">
          You have not completed any quizzes yet. Generate a quiz to test your knowledge!
        </div>
      ) : (
        <div className="item-list">
          {scores.map((item) => {
            const isExpanded = expandedId === item._id;
            const percentage = Math.round((item.score / item.totalQuestions) * 100);
            return (
              <div key={item._id} className="item-card">
                <div className="item-header">
                  <div>
                    <h3>{item.materialId?.fileName || 'Deleted Study Material'}</h3>
                    <div className="item-meta">
                      Score:{' '}
                      <strong>
                        {item.score} / {item.totalQuestions} ({percentage}%)
                      </strong>{' '}
                      &bull; {new Date(item.createdAt).toLocaleString()}
                    </div>
                  </div>
                  <button
                    type="button"
                    className="btn btn-secondary btn-sm"
                    onClick={() => setExpandedId(isExpanded ? null : item._id)}
                  >
                    {isExpanded ? 'Hide Details' : 'View Answers'}
                  </button>
                </div>

                {isExpanded && item.answers && (
                  <div style={{ marginTop: '1rem', borderTop: '1px solid var(--border)', paddingTop: '1rem' }}>
                    {item.answers.map((ans, idx) => (
                      <div key={idx} style={{ marginBottom: '1rem' }}>
                        <div>
                          <strong>
                            {idx + 1}. {ans.question}
                          </strong>
                        </div>
                        <div style={{ fontSize: '0.9rem', marginTop: '0.25rem' }}>
                          Your Answer:{' '}
                          <span style={{ color: ans.isCorrect ? 'var(--success)' : 'var(--danger)' }}>
                            {ans.selectedAnswer} {ans.isCorrect ? '(Correct)' : '(Incorrect)'}
                          </span>
                        </div>
                        {!ans.isCorrect && (
                          <div style={{ fontSize: '0.9rem' }}>
                            Correct Answer: <strong>{ans.correctAnswer}</strong>
                          </div>
                        )}
                        {ans.explanation && (
                          <div style={{ fontSize: '0.85rem', color: 'var(--text-muted)' }}>
                            Explanation: {ans.explanation}
                          </div>
                        )}
                      </div>
                    ))}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
