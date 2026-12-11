import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import api from '../api';

export default function QuizPage() {
  const [materials, setMaterials] = useState([]);
  const [selectedMaterialId, setSelectedMaterialId] = useState('');
  const [questions, setQuestions] = useState([]);
  const [selectedAnswers, setSelectedAnswers] = useState({});
  const [result, setResult] = useState(null);
  const [loadingMaterials, setLoadingMaterials] = useState(true);
  const [generating, setGenerating] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');

  useEffect(() => {
    async function loadMaterials() {
      try {
        const res = await api.get('/materials');
        const list = res.data.materials || [];
        setMaterials(list);
        if (list.length > 0) setSelectedMaterialId(list[0]._id);
      } catch (err) {
        setError(err.response?.data?.error || 'Failed to load study materials.');
      } finally {
        setLoadingMaterials(false);
      }
    }
    loadMaterials();
  }, []);

  async function handleGenerateQuiz(e) {
    e.preventDefault();
    setError('');
    setSuccess('');
    setResult(null);
    setSelectedAnswers({});

    if (!selectedMaterialId) {
      setError('Please select a study material.');
      return;
    }

    setGenerating(true);
    try {
      const res = await api.post('/ai/generate-quiz', { materialId: selectedMaterialId });
      setQuestions(res.data.questions || []);
    } catch (err) {
      setError(err.response?.data?.error || 'Failed to generate quiz.');
    } finally {
      setGenerating(false);
    }
  }

  function handleSelectOption(qIndex, option) {
    if (result) return;
    setSelectedAnswers((prev) => ({ ...prev, [qIndex]: option }));
  }

  async function handleSubmitQuiz(e) {
    e.preventDefault();
    setError('');
    setSuccess('');

    if (Object.keys(selectedAnswers).length < questions.length) {
      setError('Please answer all 5 questions before submitting.');
      return;
    }

    const answersArray = questions.map((_, idx) => selectedAnswers[idx]);
    setSubmitting(true);
    try {
      const res = await api.post('/scores', {
        materialId: selectedMaterialId,
        questions,
        selectedAnswers: answersArray,
      });
      setResult(res.data.quizScore);
      setSuccess('Quiz submitted and score saved!');
    } catch (err) {
      setError(err.response?.data?.error || 'Failed to submit quiz.');
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="container">
      <div className="page-header">
        <div>
          <h1>AI Quiz Generator</h1>
          <p className="subtitle">
            Generate 5 multiple-choice questions from your uploaded study material.
          </p>
        </div>
      </div>

      {error && <div className="alert alert-error">{error}</div>}
      {success && <div className="alert alert-success">{success}</div>}

      {loadingMaterials ? (
        <div className="loading-box">Loading your study materials...</div>
      ) : materials.length === 0 ? (
        <div className="empty-state">
          <p style={{ marginBottom: '1rem' }}>
            Upload a PDF or TXT study material first to generate quizzes.
          </p>
          <Link to="/materials" className="btn btn-primary">
            Upload Study Material
          </Link>
        </div>
      ) : (
        <>
          <div className="card">
            <form onSubmit={handleGenerateQuiz}>
              <div className="form-group">
                <label htmlFor="quiz-material">Select Study Material</label>
                <select
                  id="quiz-material"
                  className="form-control"
                  value={selectedMaterialId}
                  onChange={(e) => setSelectedMaterialId(e.target.value)}
                >
                  {materials.map((m) => (
                    <option key={m._id} value={m._id}>
                      {m.fileName}
                    </option>
                  ))}
                </select>
              </div>
              <button type="submit" className="btn btn-primary" disabled={generating}>
                {generating ? 'Generating 5 Questions...' : 'Generate Quiz'}
              </button>
            </form>
          </div>

          {generating && (
            <div className="loading-box">Creating multiple-choice questions with AI...</div>
          )}

          {questions.length > 0 && (
            <div className="card">
              {result && (
                <div className="alert alert-success" style={{ fontSize: '1.05rem' }}>
                  <strong>
                    Final Score: {result.score} / {result.totalQuestions} (
                    {Math.round((result.score / result.totalQuestions) * 100)}%)
                  </strong>
                </div>
              )}

              <form onSubmit={handleSubmitQuiz}>
                {questions.map((q, qIdx) => {
                  const graded = result?.answers?.[qIdx];
                  return (
                    <div key={qIdx} className="quiz-question">
                      <h3>
                        {qIdx + 1}. {q.question}
                      </h3>
                      <div className="quiz-options">
                        {q.options.map((opt, oIdx) => {
                          const isSelected = selectedAnswers[qIdx] === opt;
                          let extraClass = '';
                          if (graded) {
                            if (opt === graded.correctAnswer) extraClass = 'correct';
                            else if (isSelected && !graded.isCorrect) extraClass = 'incorrect';
                          }
                          return (
                            <label key={oIdx} className={`quiz-option ${extraClass}`}>
                              <input
                                type="radio"
                                name={`question-${qIdx}`}
                                value={opt}
                                checked={isSelected}
                                onChange={() => handleSelectOption(qIdx, opt)}
                                disabled={Boolean(result)}
                              />
                              <span>{opt}</span>
                            </label>
                          );
                        })}
                      </div>

                      {graded && (
                        <div style={{ marginTop: '0.75rem', fontSize: '0.9rem' }}>
                          <div>
                            <strong>Correct Answer:</strong> {graded.correctAnswer}
                          </div>
                          <div style={{ color: 'var(--text-muted)', marginTop: '0.25rem' }}>
                            <strong>Explanation:</strong> {graded.explanation}
                          </div>
                        </div>
                      )}
                    </div>
                  );
                })}

                {!result && (
                  <button type="submit" className="btn btn-primary" disabled={submitting}>
                    {submitting ? 'Submitting...' : 'Submit Quiz'}
                  </button>
                )}
              </form>
            </div>
          )}
        </>
      )}
    </div>
  );
}
