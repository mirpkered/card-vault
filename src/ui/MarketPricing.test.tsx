import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { emptyPricingCache, type PricingSummary } from '../pricing';
import { MarketPricingPanel } from './App';

afterEach(cleanup);

const summary: PricingSummary = {
  ownedValueMinor: 0, ownedPriced: 0, ownedEligible: 1,
  requiredMissingCostMinor: 0, requiredMissingPriced: 0, requiredMissingEligible: 3,
  optionalMissingCostMinor: 0, optionalMissingPriced: 0, optionalMissingEligible: 0,
};

describe('daily price reference presentation', () => {
  it('does not display a zero amount when no prices are available and supports manual refresh', () => {
    const onRefresh = vi.fn();
    render(<MarketPricingPanel summary={summary} cache={emptyPricingCache()} refreshing={false} error="" supportedItems={4} onRefresh={onRefresh}/>);
    expect(screen.getAllByText('Unavailable')).toHaveLength(2);
    expect(screen.queryByText('$0.00')).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Refresh prices' }));
    expect(onRefresh).toHaveBeenCalledOnce();
  });

  it('distinguishes a real zero-valued source estimate from unavailable pricing', () => {
    render(<MarketPricingPanel summary={{ ...summary, ownedPriced: 1 } } cache={{ ...emptyPricingCache(), lastSuccessfulRefreshAt: '2026-12-06T12:00:00.000Z' }} refreshing={false} error="" supportedItems={4} onRefresh={vi.fn()}/>);
    expect(screen.getByText('$0.00')).toBeInTheDocument();
  });
});
