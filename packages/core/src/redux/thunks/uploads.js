const { api, currentUser, failure, hasApiSession, NOT_SIGNED_IN, sameAccount } = require('./common');

// Uploads one image and returns the server's reference ({ ok, image }). The caller only records a URL the API
// actually returned, so a failed upload can never look like a saved picture.
function uploadImage(kind, asset) {
  return async (dispatch, getState) => {
    if (!hasApiSession()) return NOT_SIGNED_IN;
    const user = currentUser(getState);
    try {
      const { image } = await api().uploads.image(kind, asset);
      if (!sameAccount(getState, user)) return NOT_SIGNED_IN;
      if (!image?.url) return { ok: false, error: 'The upload did not return an image.', code: 'INVALID_UPLOAD' };
      return { ok: true, image };
    } catch (error) {
      return failure(error, 'Could not upload that image.');
    }
  };
}

module.exports = { uploadImage };
