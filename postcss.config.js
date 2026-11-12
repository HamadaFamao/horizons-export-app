import tailwindcss from 'tailwindcss';
import autoprefixer from 'autoprefixer';

const preserveFamoDeployedCascade = () => ({
	postcssPlugin: 'preserve-famo-deployed-cascade',
	OnceExit(css) {
		for (const [selector, after] of [
			['.bg-cyan-700', '.bg-yellow-500'],
			['.hover\\:bg-cyan-600:hover', '.hover\\:bg-yellow-600:hover'],
		]) {
			const cyan = css.nodes.find((node) => node.selector === selector);
			const last = css.nodes.find((node) => node.selector === after);
			if (cyan && last) {
				cyan.remove();
				last.after(cyan);
			}
		}
	},
});
preserveFamoDeployedCascade.postcss = true;

export default {
	plugins: [tailwindcss(), autoprefixer(), preserveFamoDeployedCascade()],
};
