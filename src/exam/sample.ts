import type { Exam } from './types';

export const SAMPLE_EXAM: Exam = {
  id: 'sample-maths-science-1',
  title: 'Sample paper: Mathematics and Science',
  durationMinutes: 45,
  instructions:
    'Answer all questions. Hold the space bar and speak. Release the space bar to stop. The app writes your words and reads them back to you.',
  questions: [
    {
      id: 'q1',
      text: 'Solve the equation $x^{2} - 5x + 6 = 0$. Show your working.',
      spoken: 'Solve the equation x squared minus 5 x plus 6 equals 0. Show your working.',
      marks: 4,
    },
    {
      id: 'q2',
      text: 'Find $\\frac{dy}{dx}$ when $y = 3x^{3} + \\sin(x)$.',
      spoken: 'Find d y by d x when y equals 3 x cubed plus sine of x.',
      marks: 3,
    },
    {
      id: 'q3',
      text: 'Evaluate $\\int_{0}^{2} x^{2} \\, dx$.',
      spoken: 'Evaluate the integral from 0 to 2 of x squared d x.',
      marks: 3,
    },
    {
      id: 'q4',
      text: 'State the quadratic formula. Explain what each letter means.',
      marks: 4,
    },
    {
      id: 'q5',
      text: 'Explain, in your own words, why the sky looks blue during the day.',
      marks: 6,
    },
  ],
};
