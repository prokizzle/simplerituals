import { describe, it, expect } from 'vitest';
import { render, screen } from '@testing-library/react';
import { Text } from 'react-native';
import { SectionGroup } from './SectionGroup';

describe('SectionGroup', () => {
  it('renders uppercase header', () => {
    render(
      <SectionGroup header="reminders">
        <Text>child</Text>
      </SectionGroup>,
    );
    expect(screen.getByText('REMINDERS')).toBeInTheDocument();
  });

  it('renders children inside the group card', () => {
    render(
      <SectionGroup header="about">
        <Text>my child</Text>
      </SectionGroup>,
    );
    expect(screen.getByText('my child')).toBeInTheDocument();
  });
});
