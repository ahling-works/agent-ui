import { config } from 'zod';

/**
 * A widget document forbids running text as code. Zod tries that once to see
 * whether it may build faster parsers, and the browser reports the refusal as a
 * policy violation. This tells it not to try. It has to be imported before
 * anything that defines a schema.
 */
config({ jitless: true });
