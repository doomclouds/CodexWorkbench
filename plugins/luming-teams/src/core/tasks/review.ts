import {
  parseReview,
  type ReviewInput,
  type TaskOrigin,
  type TaskRecord,
} from '../../contracts/task.ts';
import { transition } from './lifecycle.ts';

export function reviewTask(task: TaskRecord, input: ReviewInput, origin: TaskOrigin) {
  const review = parseReview(input);
  if (task.status !== 'submitted' || !task.delivery) {
    throw new Error('Only submitted deliveries can be reviewed.');
  }
  if (task.revision !== review.expectedRevision) {
    throw new Error('Stale delivery revision.');
  }

  const ids = new Set(task.request.acceptanceCriteria.map((item) => item.id));
  for (const check of review.checks) {
    if (!ids.delete(check.criterionId)) {
      throw new Error('Unknown or duplicate criterion.');
    }
  }
  if (ids.size) {
    throw new Error('Review each acceptance criterion.');
  }

  const accepted = review.decision === 'accept';
  if (accepted !== review.checks.every((item) => item.result === 'passed')) {
    throw new Error('Decision contradicts the individual checks.');
  }
  if (!accepted && !review.feedback) {
    throw new Error('Rejected deliveries require feedback.');
  }

  const result = transition(
    task,
    accepted ? 'accepted' : 'rejected',
    'finished',
    accepted ? '验收通过' : '验收未通过',
  );
  const reviewedAt = result.state.updatedAt;
  result.state.reviewedAt = reviewedAt;
  result.review = {
    ...review,
    reviewedAt,
    reviewerKind: 'codex',
    reviewerModel: origin.coordinatorModel ?? null,
  };

  return result;
}
