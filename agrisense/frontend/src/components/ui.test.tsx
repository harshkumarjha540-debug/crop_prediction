import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { ErrorState, StatusPill } from './ui';

describe('shared UI states', () => {
  it('shows the model-missing message and training command', () => {
    render(<ErrorState message="Artifact missing" modelMissing />);
    expect(screen.getByText('Model not trained')).toBeInTheDocument();
    expect(screen.getByText('python -m ml.train')).toBeInTheDocument();
  });

  it('labels abstention clearly', () => {
    render(<StatusPill status="abstain" />);
    expect(screen.getByText('Abstaining')).toBeInTheDocument();
  });
});
