export const beaches = [
    "Besant Nagar Beach",
    "Thiruvanmiyur",
    "Kottivakkam Beach",
    "Neelankarai",
    "Palavakkam",
];

export const items = [
    {id:"chair", name:"Beach chair", asset:"chair", rate:65, contents:"1 beach chair", description:"A foldable beach chair with back support for a comfortable break by the shore.", stock:[1,0,0]},
    {id:"umbrella", name:"Beach umbrella", asset:"umbrella", rate:85, contents:"1 beach umbrella", description:"Make a shady spot for your beach day with a portable umbrella.", stock:[0,1,0]},
    {id:"mat", name:"Beach mat", asset:"mat", rate:60, contents:"1 beach mat", description:"A roll-up mat that gives you a clean spot to sit on the sand.", stock:[0,0,1]},
    {id:"regular", name:"Regular package", asset:"package", rate:135, contents:"1 mat + 1 chair", description:"For 1–2 people", stock:[1,0,1], package:true},
    {id:"medium", name:"Medium package", asset:"package", rate:185, contents:"1 mat + 2 chairs", description:"For 3–4 people", stock:[2,0,1], package:true},
    {id:"large", name:"Large package", asset:"package", rate:310, contents:"2 mats + 3 chairs + 1 umbrella", description:"For 6–7 people", stock:[3,1,2], package:true},
];

export const paymentMethods = ["UPI", "Card", "Cash at station"];
export const findItem = id => items.find(item => item.id === id);
export const rentalTotal = booking => findItem(booking.itemId).rate * booking.quantity * booking.hours;
export const returnCode = booking => booking.id.replace(/^ALA-/, "ALA-R");
export const isOpen = booking => ["reserved", "active", "returnRequested"].includes(booking.status);
export const normalizeCode = code => String(code ?? "").replace(/#/g, "").trim().toUpperCase();
export const normalizeEmail = email => String(email ?? "").trim().toLowerCase();
export const normalizePhone = phone => String(phone ?? "").replace(/\D/g, "").replace(/^91(?=\d{10}$)/, "");
