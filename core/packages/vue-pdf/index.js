import VueOfficePdf from './src/main.vue';

VueOfficePdf.install = function (app) {
    app.component(VueOfficePdf.name, VueOfficePdf);
};

export { loadPdfjs, getDocument } from './src/runtime/public-api.js';
export default VueOfficePdf;
