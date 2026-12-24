import { existsSync, readFileSync } from 'fs';
import { join } from 'path';

/**
 * Simple template caching utility
 * Templates are read from disk once and cached for subsequent use
 */
class TemplateCache {
    private static cache = new Map<string, string>();

    /**
     * Load a template from disk or return cached version
     * Works identically in both unbundled tsc output and esbuild-bundled main/preload outputs.
     */
    public static load(componentDir: string, templateName: string): string {
        const cacheKey = `${componentDir}/${templateName}`;
        
        if (!this.cache.has(cacheKey)) {
            const candidates = [
                join(componentDir, `${templateName}.html`),
                join(componentDir, '..', 'components', templateName, `${templateName}.html`),
                join(componentDir, 'components', templateName, `${templateName}.html`),
            ];
            const templatePath = candidates.find((p) => existsSync(p)) || candidates[0];
            this.cache.set(cacheKey, readFileSync(templatePath, 'utf8'));
        }
        
        return this.cache.get(cacheKey)!;
    }

    /**
     * Clear the template cache
     * Useful for development/hot-reloading
     */
    public static clear(): void {
        this.cache.clear();
    }
}

export default TemplateCache;

