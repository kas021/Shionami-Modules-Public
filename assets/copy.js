document.querySelectorAll('[data-copy]').forEach(button => {
  button.addEventListener('click',async () => {
    const link = document.getElementById(button.dataset.copy)
    const status = button.closest('section').querySelector('output')
    try {
      await navigator.clipboard.writeText(link.href)
      status.textContent = 'Link copied. Paste it into Sources.'
    } catch {
      const field = document.createElement('input')
      field.readOnly = true
      field.value = link.href
      field.setAttribute('aria-label','Copy link manually')
      status.replaceChildren(field)
      field.select()
    }
  })
})
