export function getGiftTier(coins){const c=Number(coins||0);return c<1?'none':c<=99?'tiny':c<=999?'small':c<=4999?'medium':c<=49999?'large':'global';}
