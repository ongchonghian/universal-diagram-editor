import { describe, it, expect } from 'vitest';
import { getCursorContext } from './context-detection.js';

describe('cursor context', () => {
    it('copes with a cursor below the last line, as just after a switch to shorter code', () => {
        const code = 'flowchart TD\n  A --> B';
        expect(() => getCursorContext(code, 32, 1, 'mermaid')).not.toThrow();
        expect(getCursorContext(code, 32, 1, 'mermaid').isInsideBlock).toBe(true);
        expect(() => getCursorContext('@startuml\nA -> B\n@enduml', 40, 1, 'plantuml')).not.toThrow();
    });
});
