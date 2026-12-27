import { card } from '../../kit/card';

export default card({
  title: 'Clean slate',
  effect: 'Empty the capture meter.',
  runner: { emptiesMeter: true },
});
