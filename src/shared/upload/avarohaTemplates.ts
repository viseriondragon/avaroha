/**
 * Avaroha's default description templates. They differ from Gravlax's in the
 * single "More info" line, the CD scans block and the hidden transcode source.
 */
export const AVAROHA_RELEASE_TEMPLATE = `{{ spectrals }}
{% if audio_details %}
{{ audio_details }}
{% endif %}
{% if lossy_report %}
[u]Lossy Notes:[/u]
Reported as {{ lossy_report }}.

{% endif %}
{% if source_url %}
[b]More info:[/b] [url={{ source_url }}]{{ source }}[/url]{% if other_links %} | {{ other_links }}{% endif %}
{% else %}
{% if other_links %}
[b]More info:[/b] {{ other_links }}
{% endif %}
{% endif %}
{% if scans %}

{{ scans }}
{% endif %}`

export const AVAROHA_TRANSCODE_TEMPLATE = `{% if audio_details %}
{{ audio_details }}
{% endif %}
[b]Source:[/b] [hide= -] {{ source_torrent }}[/hide]
[b]Transcode process:[/b] [hide= -] {{ transcode_process }}[/hide]`
