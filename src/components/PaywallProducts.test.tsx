import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { PaywallProducts } from './PaywallProducts';

const pkg = (type: string) => ({
  identifier: type,
  packageType: type,
  product: { priceString: '$4.99', introPrice: null, pricePerMonth: null, pricePerMonthString: '' },
}) as unknown as import('react-native-purchases').PurchasesPackage;

describe('PaywallProducts non-subscription labels', () => {
  it('renders a one-time CTA and title for a non-subscription (LIFETIME/CUSTOM) package', () => {
    render(
      <PaywallProducts
        isReady
        products={[pkg('CUSTOM')]}
        purchasing={false}
        retrying={false}
        onPurchase={vi.fn()}
        onRetry={vi.fn()}
      />
    );
    expect(screen.getByText('Unlock')).toBeInTheDocument();
    expect(screen.getByText('Lifetime')).toBeInTheDocument();
    expect(screen.queryByText('Subscribe')).toBeNull();
    expect(screen.queryByText('Monthly')).toBeNull();
  });

  it('never renders subscription copy even if a bad package reaches the view', () => {
    render(
      <PaywallProducts
        isReady
        products={[pkg('MONTHLY')]}
        purchasing={false}
        retrying={false}
        onPurchase={vi.fn()}
        onRetry={vi.fn()}
      />
    );
    expect(screen.getByText('Unlock')).toBeInTheDocument();
    expect(screen.getByText('Lifetime')).toBeInTheDocument();
    expect(screen.queryByText('Subscribe')).toBeNull();
    expect(screen.queryByText('Monthly')).toBeNull();
  });
});

const PURCHASE_LABEL = 'Unlock lifetime access for $4.99, a one-time purchase';
const RETRY_LABEL = 'Retry loading the plans';

const renderProducts = (over: Partial<Parameters<typeof PaywallProducts>[0]> = {}) =>
  render(
    <PaywallProducts
      isReady
      products={[pkg('CUSTOM')]}
      purchasing={false}
      retrying={false}
      onPurchase={vi.fn()}
      onRetry={vi.fn()}
      {...over}
    />
  );

describe('PaywallProducts accessibility', () => {
  it('names the purchase card by what it buys and what it costs', () => {
    renderProducts();
    const card = screen.getByRole('button', { name: PURCHASE_LABEL });
    expect(card).toBeInTheDocument();
    expect(card).not.toHaveAttribute('aria-disabled', 'true');
    expect(card).not.toHaveAttribute('aria-busy', 'true');
  });

  it('keeps the purchase label free of subscription wording', () => {
    renderProducts();
    const label = screen.getByRole('button').getAttribute('aria-label') ?? '';
    expect(label).not.toMatch(/subscri|month|year|renew|per /i);
    expect(label).toMatch(/one-time purchase/);
  });

  it('announces the purchase card as busy and disabled while a purchase is in flight', () => {
    renderProducts({ purchasing: true });
    const card = screen.getByRole('button', { name: PURCHASE_LABEL });
    expect(card).toHaveAttribute('aria-disabled', 'true');
    expect(card).toHaveAttribute('aria-busy', 'true');
  });

  it('keeps the purchase card reachable by the same name while purchasing', () => {
    renderProducts({ purchasing: true });
    expect(screen.getByLabelText(PURCHASE_LABEL)).toBeInTheDocument();
  });

  it('does not fire onPurchase while a purchase is in flight', () => {
    const onPurchase = vi.fn();
    renderProducts({ purchasing: true, onPurchase });
    fireEvent.click(screen.getByRole('button', { name: PURCHASE_LABEL }));
    expect(onPurchase).not.toHaveBeenCalled();
  });

  it('fires onPurchase with the package when the card is activated', () => {
    const onPurchase = vi.fn();
    renderProducts({ onPurchase });
    fireEvent.click(screen.getByRole('button', { name: PURCHASE_LABEL }));
    expect(onPurchase).toHaveBeenCalledTimes(1);
    expect(onPurchase.mock.calls[0][0]).toMatchObject({ identifier: 'CUSTOM' });
  });

  it('names the retry button for what it retries', () => {
    renderProducts({ products: [] });
    const retry = screen.getByRole('button', { name: RETRY_LABEL });
    expect(retry).toBeInTheDocument();
    expect(retry).not.toHaveAttribute('aria-disabled', 'true');
    expect(retry).not.toHaveAttribute('aria-busy', 'true');
  });

  it('announces the retry button as busy and disabled while reloading', () => {
    renderProducts({ products: [], retrying: true });
    const retry = screen.getByRole('button', { name: RETRY_LABEL });
    expect(retry).toHaveAttribute('aria-disabled', 'true');
    expect(retry).toHaveAttribute('aria-busy', 'true');
  });

  it('keeps the retry name stable while its visible text changes to Retrying', () => {
    renderProducts({ products: [], retrying: true });
    expect(screen.getByText('Retrying…')).toBeInTheDocument();
    expect(screen.getByLabelText(RETRY_LABEL)).toBeInTheDocument();
  });

  it('does not fire onRetry while a reload is already running', () => {
    const onRetry = vi.fn();
    renderProducts({ products: [], retrying: true, onRetry });
    fireEvent.click(screen.getByRole('button', { name: RETRY_LABEL }));
    expect(onRetry).not.toHaveBeenCalled();
  });
});
