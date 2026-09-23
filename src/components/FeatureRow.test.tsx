import { describe, it, expect } from 'vitest';
import { render, screen } from '@testing-library/react';
import { FeatureRow } from './FeatureRow';

describe('FeatureRow', () => {
  it('renders icon and text', () => {
    render(<FeatureRow icon="●" text="Priority support" />);
    expect(screen.getByText('●')).toBeInTheDocument();
    expect(screen.getByText('Priority support')).toBeInTheDocument();
  });
});
