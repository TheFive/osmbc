import { Router } from "express";
import osmcalLoader from "../model/osmcalLoader.js";


import auth from "../routes/auth.js";


const router = Router();


function getEventTable(req, res, next) {
  const lang = req.query.lang;
  const blogStartDate = req.body.blogStartDate;
  osmcalLoader.getEventCalendarCb(lang, blogStartDate, function(err, result) {
    if (err) return next(err);
    // the editor saves the article afterwards, so no comment here: the page
    // shows the hint below the field (header, as the body is the markdown)
    const hint = osmcalLoader.missingPlacesHint(result.missing);
    if (hint) res.set("X-OSMBC-Calendar-Hint", encodeURIComponent(hint));
    return res.end(result.md);
  });
}

router.post("/getEventTable", auth.checkRole("full"), getEventTable);


export default router;
