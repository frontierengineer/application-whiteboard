// What a new whiteboard holds.

export const STARTER = `{"board":"Untitled","direction":"LR"}
// Define node types once; their meaning shows up in the legend.
{"def":"service","shape":"rect","desc":"A program that runs"}
{"def":"store","shape":"rect","fill":"gray","desc":"Where data is kept"}
{"def":"stream","shape":"ellipse","color":"blue","desc":"Messages in order"}
{"def":"async","kind":"edge","line":"dashed","desc":"Sent, not waited for"}
{"node":"client","type":"service","label":"Client"}
{"node":"api","type":"service","label":"API"}
{"node":"db","type":"store","label":"Database"}
{"edge":"client-api","from":"client","to":"api","label":"HTTPS"}
{"edge":"api-db","from":"api","to":"db"}
`;
