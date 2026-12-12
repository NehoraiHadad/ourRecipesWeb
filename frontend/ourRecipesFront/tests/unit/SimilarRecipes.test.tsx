import { fireEvent, render, screen } from '@testing-library/react';
import { expect, it, vi } from 'vitest';
import SimilarRecipes from '@/components/management/SimilarRecipes';

const post = vi.hoisted(() => vi.fn());
vi.mock('@/services/apiService', () => ({ apiService: {post} }));

it('compares on demand, opens the original separately and invalidates results after edits', async () => {
  post.mockResolvedValue({data:{matches:[{
    title:'לחם', sameTitle:true, telegramId:-42, shared:['קמח'], existingOnly:['סוכר'],
    draftOnly:['דבש'], changedMeasures:[]
  }], scanned:4, partial:false}});
  const {rerender} = render(<SimilarRecipes title="לחם" ingredients="קמח" />);
  expect(post).not.toHaveBeenCalled();
  fireEvent.click(screen.getByRole('button', {name:'בדיקת מתכונים דומים'}));
  const link = await screen.findByRole('link');
  expect(link).toHaveAttribute('target','_blank');
  expect(link).toHaveAttribute('href','/recipe/-42');
  expect(screen.getByText(/רק בטיוטה/)).toHaveTextContent('דבש');
  rerender(<SimilarRecipes title="לחם" ingredients="סוכר" />);
  expect(screen.queryByRole('link')).toBeNull();
  expect(post).toHaveBeenCalledTimes(1);
});
