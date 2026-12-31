import MarkdownIt from 'markdown-it'

// Adapted from the current product's assistant-presentation. Display only:
// model text cannot execute markup, load media or navigate the application.
const markdown = new MarkdownIt({ html: false, linkify: false, breaks: true, typographer: false })
markdown.renderer.rules.image = (tokens, index) => markdown.utils.escapeHtml(tokens[index]!.content)
markdown.renderer.rules.link_open = () => '<span class="assistant-document-link">'
markdown.renderer.rules.link_close = () => '</span>'
markdown.renderer.rules.table_open = () => '<div class="assistant-document-table" role="region" aria-label="回复中的表格" tabindex="0"><table>'
markdown.renderer.rules.table_close = () => '</table></div>'
export function renderAssistantDocument(content: string): string { return markdown.render(content) }
