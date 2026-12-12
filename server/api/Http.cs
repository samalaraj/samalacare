namespace SamalaCare.Api;

public static class Http
{
    /// <summary>
    /// "You are signed in but not allowed to do this." Results.Forbid() needs a sign-in scheme that this
    /// server does not use, so it ended as a 500 error. This is a plain 403 with a message instead.
    /// </summary>
    public static IResult Denied(string message = "You don't have access to this.") =>
        Results.Json(new { error = message }, statusCode: StatusCodes.Status403Forbidden);
}
