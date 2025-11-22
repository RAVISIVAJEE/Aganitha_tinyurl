// Handles Dashboard Logic

const form = document.getElementById('createForm');
const tableBody = document.getElementById('linksTable');
const msg = document.getElementById('message');

async function loadLinks() {
    try {
        const res = await fetch('/api/links');
        const links = await res.json();
        
        tableBody.innerHTML = links.map(link => `
            <tr>
                <td><a href="/code/${link.code}" style="font-weight:bold;">${link.code}</a></td>
                <td class="truncate" title="${link.original_url}">${link.original_url}</td>
                <td>${Math.max(0, link.clicks - 1)}</td>
                <td>
                    <a href="/code/${link.code}" class="btn" style="font-size:0.8rem; padding:0.25rem 0.5rem; margin-right:0.5rem;">Stats</a>
                    <button onclick="deleteLink('${link.code}')" class="btn btn-delete">Delete</button>
                </td>
            </tr>
        `).join('');
    } catch (err) {
        console.error('Failed to load links', err);
    }
}

form.addEventListener('submit', async (e) => {
    e.preventDefault();
    msg.classList.add('hidden');
    
    const formData = new FormData(form);
    const payload = {
        url: formData.get('url'),
        code: formData.get('code') || undefined
    };

    try {
        const res = await fetch('/api/links', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(payload)
        });

        const data = await res.json();

        if (!res.ok) {
            throw new Error(data.error || 'Something went wrong');
        }

        form.reset();
        loadLinks();
    } catch (err) {
        msg.textContent = err.message;
        msg.classList.remove('hidden');
    }
});

window.deleteLink = async (code) => {
    if (!confirm('Are you sure?')) return;
    await fetch(`/api/links/${code}`, { method: 'DELETE' });
    loadLinks();
};

// Initial Load
loadLinks();